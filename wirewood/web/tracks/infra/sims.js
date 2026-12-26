// Small Python stand-ins for tools that aren't installed: a YAML subset reader, a Dockerfile
// layer cache, a reconciling mini cluster and an HCL subset reader. All are simulations.
import { S } from '../maths/lib.js';

export const YAML = S`
"""A reader for the part of YAML these lessons use (not all of YAML): maps, lists,
[a, b], {a: 1}, quotes, comments, --- between documents. Real tools use a full parser."""
import re
def scalar(s):
    s = s.strip()
    if s[:1] in "\"'" and s[-1:] == s[:1] and len(s) > 1: return s[1:-1]
    if s[:1] == "[" and s[-1:] == "]": return [scalar(x) for x in s[1:-1].split(",") if x.strip()]
    if s[:1] == "{" and s[-1:] == "}":
        return {k.strip(): scalar(v) for k, v in (x.split(":", 1) for x in s[1:-1].split(",") if x.strip())}
    if s in ("true", "false"): return s == "true"
    if s in ("null", "~", ""): return None
    if re.fullmatch(r"-?\d+", s): return int(s)
    if re.fullmatch(r"-?\d+\.\d+", s): return float(s)
    return s
KEY = re.compile(r"""("[^"]*"|'[^']*'|[^\s:'"\[{][^:]*?):(\s+|$)(.*)""")
def block(rows, i, ind):
    if rows[i][1].startswith("-") and (rows[i][1] == "-" or rows[i][1][1] == " "):
        out = []
        while i < len(rows) and rows[i][0] == ind and rows[i][1][:1] == "-":
            rest = rows[i][1][1:].strip()
            if rest and KEY.match(rest):
                rows[i] = (ind + 2, rest, rows[i][2]); v, i = block(rows, i, ind + 2)
            elif rest: v, i = scalar(rest), i + 1
            else: v, i = block(rows, i + 1, rows[i + 1][0])
            out.append(v)
        return out, i
    out = {}
    while i < len(rows) and rows[i][0] == ind:
        m = KEY.match(rows[i][1])
        if not m: raise ValueError("line %d: expected 'key: value'" % rows[i][2])
        k, v = scalar(m[1]), m[3].strip(); i += 1
        if v: out[k] = scalar(v)
        elif i < len(rows) and (rows[i][0] > ind or rows[i][0] == ind and rows[i][1][:1] == "-"):
            out[k], i = block(rows, i, rows[i][0])
        else: out[k] = None
    if i < len(rows) and rows[i][0] > ind: raise ValueError("line %d: indented too far" % rows[i][2])
    return out, i
def load_all(text):
    docs, rows = [], []
    for n, line in enumerate(text.split("\n") + ["---"], 1):
        if "\t" in line: raise ValueError("line %d: YAML does not allow tabs" % n)
        line = re.sub(r"(^|\s)#.*", "", line).rstrip()
        if line == "---":
            if rows:
                v, i = block(rows, 0, rows[0][0])
                if i < len(rows): raise ValueError("line %d: the indentation does not fit" % rows[i][2])
                docs.append(v)
            rows = []
        elif line.strip(): rows.append((len(line) - len(line.lstrip()), line.strip(), n))
    return docs
def load(text): return (load_all(text) or [None])[0]
`;

export const DOCKER = S`
"""A SIMULATION of docker build: layers and the cache. Times and sizes are made up
but in proportion. It reads the real Dockerfile instructions used in these lessons."""
import fnmatch, hashlib
BASES = {"python:3.12": 1000, "python:3.12-slim": 130, "alpine:3.20": 8}
class Image:
    def __init__(s): s.steps, s.mb, s.files, s.user, s.cmd, s.pkgs = [], 0, {}, "root", None, False
    @property
    def seconds(s): return sum(x[2] for x in s.steps)
    def rebuilt(s): return [x[0] for x in s.steps if not x[1]]
def build(dockerfile, context, cache=None):
    cache = set() if cache is None else cache
    stages, img, key, log = {}, None, "", []
    ignore = context.get(".dockerignore", "").split()
    for n, raw in enumerate(dockerfile.split("\n"), 1):
        line = raw.strip()
        if not line or line.startswith("#"): continue
        op, _, arg = line.partition(" "); op = op.upper(); arg = arg.strip()
        secs, mb, extra = 0, 0, ""
        if op == "FROM":
            base, _, name = arg.partition(" AS ")
            if base not in BASES: raise ValueError("line %d: unknown base %s" % (n, base))
            img = Image(); img.mb = BASES[base]; key = base
            if name: stages[name.strip()] = img
        elif img is None: raise ValueError("line %d: the first instruction must be FROM" % n)
        elif op == "COPY":
            parts = arg.split(); src = img
            if parts[0].startswith("--from="):
                src = stages[parts.pop(0)[7:]]; got = {p: src.files[p] for p in parts[:-1]}
                mb = 40 if src.pkgs else 1; img.pkgs |= src.pkgs
            else:
                got = {}
                for pat in parts[:-1]:
                    hit = {p: v for p, v in context.items() if (pat == "." or fnmatch.fnmatch(p, pat))
                           and not any(fnmatch.fnmatch(p, g) or p.startswith(g + "/") for g in ignore)}
                    if not hit: raise ValueError("line %d: COPY %s: no such file" % (n, pat))
                    got.update(hit)
                mb = sum(300 if p.startswith(".git/") or p.endswith(".wav") else 1 for p in got)
            img.files.update(got); extra = repr(sorted(got.items()))
        elif op == "RUN":
            if "pip install" in arg:
                if "requirements.txt" in arg and "requirements.txt" not in img.files:
                    raise ValueError("line %d: requirements.txt has not been copied in yet" % n)
                secs, mb, img.pkgs = 90, 200, True
            elif "apt-get" in arg: secs, mb = 40, 150
            else: secs, mb = 2, 1
        elif op == "USER": img.user = arg
        elif op in ("CMD", "ENTRYPOINT"): img.cmd = arg
        elif op not in ("WORKDIR", "ENV", "EXPOSE", "ARG", "LABEL", "HEALTHCHECK"):
            raise ValueError("line %d: unknown instruction %s" % (n, op))
        key = hashlib.sha256((key + line + extra).encode()).hexdigest()
        hit = op == "FROM" or key in cache
        cache.add(key); img.mb += mb
        img.steps.append((line, hit, 0 if hit else secs or 1, mb))
    return img
def report(i):
    for line, hit, secs, mb in i.steps:
        print("CACHED" if hit else "%4ds " % secs, "%5d MB " % mb, line)
    print("total %ds, image %d MB, runs as %s" % (i.seconds, i.mb, i.user))
`;

export const KUBE = S`
"""A SIMULATION of a Kubernetes cluster: you apply real manifests, and a loop
compares what you asked for with what exists, once a simulated second."""
import hashlib, json, math, miniyaml
IMAGES = {  # what each pretend image does when it runs
  "setlist:1": dict(port=8080, boot=3, mem=60, paths=["/", "/healthz", "/ready"]),
  "setlist:2": dict(port=8080, boot=5, mem=70, paths=["/", "/healthz", "/ready"]),
  "setlist:slow": dict(port=8080, boot=25, mem=70, paths=["/", "/healthz", "/ready"]),
  "setlist:crash": dict(port=8080, boot=2, mem=60, paths=[], crash="KeyError: DATABASE_URL"),
  "setlist:hungry": dict(port=8080, boot=3, mem=300, paths=["/", "/healthz", "/ready"]),
}
def cpu(x): x = str(x); return int(x[:-1]) if x.endswith("m") else int(float(x) * 1000)
def mem(x):
    x = str(x)
    for u, k in (("Mi", 1), ("Gi", 1024)):
        if x.endswith(u): return int(float(x[:-2]) * k)
    raise ValueError("memory needs a unit, such as 128Mi: " + x)
class Cluster:
    def __init__(s, nodes=(("node-a", 1000, 1024), ("node-b", 1000, 1024))):
        s.nodes, s.deploys, s.services, s.pods, s.n, s.t = list(nodes), {}, {}, [], 0, 0
    def apply(s, text):
        for d in miniyaml.load_all(text):
            kind, name = d.get("kind"), (d.get("metadata") or {}).get("name")
            if not name: raise ValueError("every object needs metadata.name")
            if kind == "Deployment":
                sp = d["spec"]; want = sp["selector"]["matchLabels"]
                have = sp["template"]["metadata"].get("labels") or {}
                if any(have.get(k) != v for k, v in want.items()):
                    raise ValueError("rejected: selector does not match template labels")
                if d.get("apiVersion") != "apps/v1": raise ValueError("a Deployment is apiVersion apps/v1")
                s.deploys[name] = sp
            elif kind == "Service": s.services[name] = d["spec"]
            else: raise ValueError("this simulation knows Deployment and Service, not %s" % kind)
    def used(s, node, i): return sum(p[("cpu", "mem")[i]] for p in s.pods if p["node"] == node)
    def event(s, p, m):
        if m not in p["events"]: p["events"].append(m)
    def tick(s):
        s.t += 1
        for name, sp in s.deploys.items():
            tpl = sp["template"]; h = hashlib.sha1(json.dumps(tpl, sort_keys=True).encode()).hexdigest()[:6]
            c = tpl["spec"]["containers"][0]; r = sp.get("replicas", 1)
            ru = (sp.get("strategy") or {}).get("rollingUpdate") or {}
            def amount(v, up):
                if isinstance(v, str): v = r * int(v.rstrip("%")) / 100
                return math.ceil(v) if up else math.floor(v)
            surge = amount(ru.get("maxSurge", "25%"), True); gone = amount(ru.get("maxUnavailable", "25%"), False)
            mine = [p for p in s.pods if p["dep"] == name]
            new = [p for p in mine if p["hash"] == h]; old = [p for p in mine if p["hash"] != h]
            while len(new) < r and len(new) + len(old) < r + surge:
                req = (c.get("resources") or {}).get("requests") or {}
                lim = (c.get("resources") or {}).get("limits") or {}
                s.n += 1
                p = dict(name="%s-%s-%d" % (name, h, s.n), dep=name, hash=h, labels=tpl["metadata"].get("labels", {}),
                    c=c, node=None, status="Pending", ready=False, restarts=0, age=0, fails=0, wait=0, events=[],
                    cpu=cpu(req.get("cpu", lim.get("cpu", 0))), mem=mem(req.get("memory", lim.get("memory", "0Mi"))))
                s.pods.append(p); new.append(p)
            for p in new[r:]: s.pods.remove(p)
            for p in sorted(old, key=lambda p: p["ready"]):
                ready = sum(q["ready"] for q in s.pods if q["dep"] == name)
                if not p["ready"] or ready > r - gone: s.pods.remove(p)
        for p in s.pods: s.step(p)
    def step(s, p):
        c = p["c"]
        if p["node"] is None:
            for n, C, M in s.nodes:
                if s.used(n, 0) + p["cpu"] <= C and s.used(n, 1) + p["mem"] <= M:
                    p["node"] = n; s.event(p, "Scheduled to " + n); break
            else: s.event(p, "FailedScheduling: no node has enough unrequested cpu and memory"); return
        img = IMAGES.get(c.get("image"))
        if img is None:
            p["status"] = "ImagePullBackOff"; s.event(p, "Failed to pull image %r" % c.get("image")); return
        if p["wait"] > 0: p["wait"] -= 1; return
        p["status"] = "Running"; p["age"] += 1
        def restart(why):
            p["restarts"] += 1; p["age"] = 0; p["fails"] = 0; p["ready"] = False
            p["wait"] = min(2 ** p["restarts"], 30); s.event(p, why)
        lim = ((c.get("resources") or {}).get("limits") or {}).get("memory")
        if lim and img["mem"] > mem(lim) and p["age"] >= img["boot"]:
            restart("OOMKilled: used more than its limit of " + str(lim)); p["status"] = "OOMKilled"; return
        if img.get("crash") and p["age"] >= img["boot"]:
            restart("container exited with code 1"); p["status"] = "CrashLoopBackOff"; return
        up = p["age"] >= img["boot"]
        def ok(pr):
            g = pr["httpGet"]; return up and g.get("port") == img["port"] and g.get("path") in img["paths"]
        live, ready = c.get("livenessProbe"), c.get("readinessProbe")
        if live:
            d, per = live.get("initialDelaySeconds", 0), live.get("periodSeconds", 10)
            if p["age"] > d and (p["age"] - d - 1) % per == 0:
                p["fails"] = 0 if ok(live) else p["fails"] + 1
                if p["fails"] >= live.get("failureThreshold", 3): restart("Liveness probe failed, restarting"); return
        was = p["ready"]; p["ready"] = ok(ready) if ready else True
        if ready and up and not p["ready"] and not was: s.event(p, "Readiness probe failed")
    def run(s, seconds):
        for _ in range(seconds): s.tick()
    def endpoints(s, svc):
        sel = s.services[svc].get("selector") or {}
        return [p for p in s.pods if p["ready"] and sel and all(p["labels"].get(k) == v for k, v in sel.items())]
    def request(s, svc, path="/"):
        if svc not in s.services: return "no such service"
        eps = s.endpoints(svc)
        if not eps: return "no endpoints"
        ports = s.services[svc]["ports"][0]; to = ports.get("targetPort", ports["port"])
        p = eps[s.t % len(eps)]; img = IMAGES[p["c"]["image"]]
        if to != img["port"] or p["age"] < img["boot"]: return "connection refused"
        return "200" if path in img["paths"] else "404"
    def ready(s, dep): return sum(p["ready"] for p in s.pods if p["dep"] == dep)
    def get_pods(s):
        for p in s.pods:
            print("%-22s %d/1  %-17s %d  %s" % (p["name"], p["ready"], p["status"], p["restarts"], p["node"] or "-"))
    def describe(s, name):
        p = next(p for p in s.pods if p["name"] == name)
        print(name, "image", p["c"].get("image")); print("\n".join("  " + e for e in p["events"]))
    def logs(s, name):
        p = next(p for p in s.pods if p["name"] == name); img = IMAGES.get(p["c"].get("image"), {})
        print(img.get("crash") or "listening on %s" % img.get("port"))
`;

export const HCL = S`
"""A reader for a small part of Terraform's language (HCL):
resource "type" "name" { key = "text" | 3 | true | type.name.attr }
load(text) -> {"type.name": {key: value}}; a reference becomes Ref("type.name", "attr")."""
import re
from collections import namedtuple
Ref = namedtuple("Ref", "addr attr")
def load(text):
    text = re.sub(r"(?m)^\s*#.*$", "", text); out = {}
    head = re.compile(r'\s*resource\s+"([\w-]+)"\s+"([\w-]+)"\s*\{(.*?)\n\}', re.S)
    pos = 0
    while text[pos:].strip():
        m = head.match(text, pos)
        if not m: raise ValueError('expected: resource "type" "name" { ... } near ' + repr(text[pos:].strip()[:30]))
        body = {}
        for line in filter(None, (l.strip() for l in m[3].split("\n"))):
            k, eq, v = (x.strip() for x in line.partition("="))
            if not eq: raise ValueError("expected key = value: " + line)
            if v[:1] == '"': body[k] = v[1:-1]
            elif v in ("true", "false"): body[k] = v == "true"
            elif v.isdigit(): body[k] = int(v)
            elif re.fullmatch(r"[\w-]+\.[\w-]+\.\w+", v): body[k] = Ref(*v.rsplit(".", 1))
            else: raise ValueError("this reader can't take the value " + v)
        out[m[1] + "." + m[2]] = body; pos = m.end()
    return out
`;
