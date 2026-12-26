// Chapter 4: running it for real. Cloud IAM, infrastructure as code, delivery, watching, breaking.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';
import { onFile, TF, YML, KB } from './lib.js';

const TFRUN = S`
import minihcl
want = minihcl.load(open("main.tf").read())
# what a refresh found in the real cloud
real = {"bucket.takes": {"region": "eu-west-1", "versioning": False},
        "server.web": {"size": "small", "count": 1}}
def changes():
    out = []
    for a in sorted(set(want) | set(real)):
        if a not in real: out.append("create " + a)
        elif a not in want: out.append("destroy " + a)
        elif want[a] != real[a]: out.append("change " + a)
    return out
print("\n".join(changes()) or "no changes")
`;
const CIRUN = S`
import miniyaml
wf = miniyaml.load(open("ci.yml").read())
J = wf["jobs"]
def needs(j):
    n = J[j].get("needs") or []
    return [n] if isinstance(n, str) else n
def ran(failing):
    done, ok = [], set()
    for _ in J:
        for j in J:
            if j not in done and all(n in ok for n in needs(j)):
                done.append(j)
                if j not in failing: ok.add(j)
    return done
print("if the tests fail, these run:", ran({"test"}))
`;

export default [
  { id: 'cloud', title: 'cloud building blocks and IAM', minutes: 20, bench: 'python', lang: 'python',
    chapter: 'running it', chapterNote: 'rented machines, repeatable changes, and staying up',
    blurb: 'what you rent, and who is allowed to touch it',
    steps: [
      { say: `<p>A cloud rents you a few kinds of thing: <b>compute</b> (virtual machines, containers, functions run on demand),
          <b>object storage</b> (files by name, such as field recordings), <b>block storage</b> (disks), managed
          <b>databases</b>, <b>queues</b>, and <b>networks</b> (a private one with subnets cut by CIDR). A <b>region</b> is a
          place; its <b>zones</b> fail independently.</p>`,
        quiz: { q: 'Where do thousands of audio files belong, to be fetched by many machines?', options: ['Object storage', 'The disk of one virtual machine', 'A queue'], answer: 0,
          why: 'It is shared, durable and priced per byte stored and moved.', wrong: { 1: 'Lose the machine or disk and they are gone, and others cannot read it easily.', 2: 'A queue passes messages to workers.' } } },
      { say: `<p><b>IAM</b> (identity and access management) decides who may do what. A <b>policy</b> is a list of statements:
          Allow or Deny, actions, resources. The rule in AWS, and much the same elsewhere: <b>everything is denied unless
          allowed, and an explicit Deny beats any Allow</b>.</p>`,
        task: 'Write <code>allowed</code>. <code>*</code> in a pattern matches anything (<code>fnmatchcase</code> does that).',
        ...fill(S`
from fnmatch import fnmatchcase

def hit(patterns, value):
    return any(fnmatchcase(value, p) for p in patterns)

def allowed(policy, action, resource):
    ⟪ok = False
    for st in policy["Statement"]:
        if hit(st["Action"], action) and hit(st["Resource"], resource):
            if st["Effect"] == "Deny":
                return False
            ok = True
    return ok¦return True⟫

policy = {"Statement": [
    {"Effect": "Allow", "Action": ["s3:*"],
     "Resource": ["arn:aws:s3:::takes/*"]},
    {"Effect": "Deny", "Action": ["s3:DeleteObject"],
     "Resource": ["*"]}]}
`), ...ask([['allowed(policy, "s3:GetObject", "arn:aws:s3:::takes/a.wav")', true], ['allowed(policy, "s3:DeleteObject", "arn:aws:s3:::takes/a.wav")', false, 'Deny wins.'], ['allowed(policy, "s3:GetObject", "arn:aws:s3:::bank/x")', false, 'Nothing allows it, so it is denied.']]) },
      { say: `<p><b>Least privilege</b>: give a program only what it needs. Prefer <b>roles</b>, which hand out short-lived
          credentials, to long-lived keys pasted into files.</p>`,
        task: 'The website only reads posters. Write a policy that allows exactly that.',
        ...fill(S`
import json
policy = json.loads('''
{"Version": "2012-10-17",
 "Statement": [{
   "Effect": "Allow",
   "Action": ⟪["s3:GetObject"]¦["*"]⟫,
   "Resource": ⟪["arn:aws:s3:::posters/*"]¦["*"]⟫
 }]}
''')
`), ...ask([['policy["Statement"][0]["Action"]', ['s3:GetObject'], 'Only reading objects.'], ['policy["Statement"][0]["Resource"]', ['arn:aws:s3:::posters/*'], 'Only what is inside the posters bucket.']]) },
      { say: `<p>Leaked keys are found by bots quickly.</p>`,
        quiz: { q: 'You pushed an access key to a public repository, then removed it in the next commit. Now what?', options: ['Revoke the key now, make a new one, check the logs for use', 'Nothing, it is removed', 'Make the repository private'], answer: 0,
          why: 'It is still in history and may already be copied.', wrong: { 1: 'Git keeps it.', 2: 'Too late for anyone who has it.' } } },
    ] },

  { id: 'iac', title: 'infrastructure as code', minutes: 24, bench: 'python', lang: 'python',
    blurb: 'describe the cloud in files, see the plan, then apply',
    steps: [
      { say: `<p>Clicking in a web console leaves no record. <b>Infrastructure as code</b> writes what should exist in files.
          <b>Terraform</b> (and its open fork OpenTofu) compares the files with its <b>state</b>, its memory of what it made,
          shows a <b>plan</b>, and on <b>apply</b> makes the changes. Write the heart of it.</p>`,
        task: 'Make <code>plan</code> list <code>("create"|"update"|"delete", name)</code>, sorted by name, leaving unchanged things out.',
        ...fill(S`
def plan(want, state):
    out = []
    for name in sorted(set(want) | set(state)):
        ⟪if name not in state:
            out.append(("create", name))
        elif name not in want:
            out.append(("delete", name))
        elif want[name] != state[name]:
            out.append(("update", name))¦out.append(("create", name))⟫
    return out
`), ...ask([['plan({"a": 1, "b": 2}, {"b": 3, "c": 4})', [['create', 'a'], ['update', 'b'], ['delete', 'c']]], ['plan({"a": 1}, {"a": 1})', [], 'Running it twice must change nothing.']]) },
      { say: `<p>Things depend on each other: a server needs its network first. Terraform reads the references and orders the
          work; deleting goes in reverse.</p>`,
        task: 'Write <code>order(deps)</code>: each name after everything it needs; raise <code>ValueError</code> on a cycle.',
        ...fill(S`
def order(deps):
    """deps: name -> list of names it needs"""
    done = []
    while len(done) < len(deps):
        ready = ⟪[n for n in sorted(deps)
                 if n not in done and all(d in done for d in deps[n])]¦sorted(deps)⟫
        ⟪if not ready:
            raise ValueError("cycle")¦⟫
        done += ready
    return done
`), ...ask([['order({"app": ["db", "net"], "db": ["net"], "net": []})', ['net', 'db', 'app']], ['raises(lambda: order({"a": ["b"], "b": ["a"]}))', 'ValueError']], { setup: 'def raises(f):\n    try: f()\n    except Exception as e: return type(e).__name__\n    return "nothing"' }) },
      { say: `<p><b>Drift</b> is when reality no longer matches the files, because someone changed it by hand. The next plan shows
          it, and apply would undo the hand change. Either revert it or write it into the code.</p>
          <p>Below is real Terraform language with made-up resource types, read by a tiny reader.</p>`,
        task: 'Someone made the server size <code>small</code>, count 1, during a busy night and it should stay. Also turn versioning on for the bucket on purpose: edit <code>main.tf</code> so the plan has only that one change.',
        ...onFile('main.tf', 'sh', TFRUN, S`
resource "bucket" "takes" {
  region = "eu-west-1"
  versioning = ⟪true¦false⟫
}

resource "server" "web" {
  size = ⟪"small"¦"medium"⟫
  count = 1
}
`, [['changes()', ['change bucket.takes'], 'Make the server block match reality, and change only versioning.']], TF) },
      { say: `<p>State can hold secrets and must not be edited by two people at once, so teams keep it in shared, locked, access
          controlled storage. And read every plan.</p>`,
        quiz: { q: 'A plan says a database "must be replaced". What does apply do?', options: ['Destroys it and creates an empty new one', 'Edits it in place', 'Copies the data across for you'], answer: 0,
          why: 'Some attributes cannot be changed on a live resource. Stop and think, back up, or find another way.', wrong: { 1: 'That would be shown as an update.', 2: 'Terraform manages resources, not their contents.' } } },
    ] },

  { id: 'delivery', title: 'CI/CD and safe rollouts', minutes: 20, bench: 'python', lang: 'python',
    blurb: 'from a commit to users, with a way back',
    steps: [
      { say: `<p><b>CI</b> runs tests on each change. <b>CD</b> carries what passed to production. In GitHub Actions a workflow has
          <b>jobs</b>, which run side by side unless one <code>needs</code> another.</p>`,
        task: 'This deploys even when tests fail. Make <code>build</code> wait for <code>test</code>, and <code>deploy</code> for <code>build</code>.',
        ...onFile('ci.yml', 'yaml', CIRUN, S`
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - run: python -m unittest
  build:
⟪    needs: test
¦⟫    runs-on: ubuntu-latest
    steps:
      - run: docker build -t setlist .
  deploy:
⟪    needs: build
¦⟫    runs-on: ubuntu-latest
    steps:
      - run: ./deploy.sh
`, [['ran({"test"})', ['test'], 'Something still runs after failed tests.'], ['ran(set())', ['test', 'build', 'deploy']]], YML) },
      { say: `<p>Build once, then move that same image (by digest) through test, staging and production. A <b>canary</b> gives the new
          version a small share of traffic first; you compare its errors with the old one before going on. <b>Blue/green</b>
          runs both in full and switches over.</p>`,
        task: 'Write <code>verdict</code>: <code>"wait"</code> under 1000 canary requests; <code>"rollback"</code> if the canary error rate is more than twice the old rate and above 1%; else <code>"promote"</code>.',
        ...fill(S`
def verdict(old_err, old_n, new_err, new_n):
    ⟪if new_n < 1000:
        return "wait"
    old, new = old_err / old_n, new_err / new_n
    if new > 2 * old and new > 0.01:
        return "rollback"¦⟫
    return "promote"
`), ...ask([['verdict(10, 9000, 0, 50)', 'wait', '50 requests prove nothing.'], ['verdict(90, 9000, 60, 1000)', 'rollback'], ['verdict(90, 9000, 11, 1000)', 'promote'], ['verdict(0, 9000, 2, 1000)', 'promote', '0.2% is under the 1% floor.']]) },
      { say: `<p>The database does not roll back with your code. Change it in steps that the old and new versions can both live
          with: <b>expand</b> (add), move the data and the code, then <b>contract</b> (remove) later.</p>`,
        quiz: { q: 'You want to rename a column with no downtime. First release?', options: ['Add the new column and write to both', 'Rename it and deploy the new code at once', 'Drop the old column'], answer: 0,
          why: 'During a rollout both versions run. Each must find what it expects.', wrong: { 1: 'Old pods still ask for the old name.', 2: 'That breaks everything running now.' } } },
    ] },

  { id: 'observe', title: 'observability', minutes: 20, bench: 'python', lang: 'python',
    blurb: 'logs, metrics and traces: asking a running system questions',
    steps: [
      { say: `<p><b>Metrics</b> are numbers over time: cheap, good for alarms. <b>Logs</b> are events, one per line. <b>Traces</b>
          follow one request through many services. Averages hide the unlucky: the <b>95th percentile</b> (p95) is the time that
          95 of 100 requests beat.</p>`,
        task: 'Write <code>percentile(xs, p)</code> by the nearest-rank rule: the value at position ceil(p% of n), counting from 1.',
        ...fill(S`
import math, show

def percentile(xs, p):
    ⟪s = sorted(xs)
    return s[math.ceil(p * len(s) / 100) - 1]¦return sum(xs) / len(xs)⟫

times = [20] * 90 + [30] * 4 + [900] * 6
show.bars(times, title="request times, ms")
print(sum(times) / 100, percentile(times, 95))
`), ...ask([['percentile(times, 50)', 20], ['percentile(times, 95)', 900], ['percentile([5, 1, 3], 100)', 5]]) },
      { say: `<p>Write logs as <b>structured</b> lines (JSON) with a <b>request id</b>, so a machine can filter them. Never log
          passwords or tokens.</p>`,
        task: 'Count errors per route from JSON lines, skipping lines that are not JSON.',
        ...fill(S`
import json
def errors(lines):
    out = {}
    for line in lines:
        ⟪try:
            e = json.loads(line)
        except ValueError:
            continue¦e = json.loads(line)⟫
        ⟪if e["status"] >= 500:
            out[e["route"]] = out.get(e["route"], 0) + 1¦pass⟫
    return out

log = ['{"route": "/gigs", "status": 500}', 'starting up',
       '{"route": "/gigs", "status": 200}',
       '{"route": "/buy", "status": 503}',
       '{"route": "/gigs", "status": 502}']
`), ...ask([['errors(log) == {"/gigs": 2, "/buy": 1}', true, 'Count statuses of 500 and above, by route.']]) },
      { say: `<p>A trace is a tree of <b>spans</b>, each a timed piece of work. The slow part is the span with the most time of its
          own, not the longest one: the root is always longest.</p>`,
        task: 'Find the span with the most <i>self</i> time (its duration minus its children\'s).',
        ...fill(S`
spans = [("request", None, 400), ("auth", "request", 20),
         ("handler", "request", 370), ("query", "handler", 310),
         ("render", "handler", 40)]

def slowest(spans):
    own = {name: ms for name, parent, ms in spans}
    for name, parent, ms in spans:
        ⟪if parent:
            own[parent] -= ms¦pass⟫
    return max(own, key=own.get)
`), ...ask([['slowest(spans)', 'query', 'Subtract each child from its parent first.']]) },
      { say: `<p>Alert on what users feel.</p>`,
        quiz: { q: 'Which alert is worth waking someone for?', options: ['5% of checkout requests are failing', 'CPU is at 85% on one machine', 'A pod restarted once'], answer: 0,
          why: 'Causes come and go; harm to users is what matters. Keep the rest on a dashboard.', wrong: { 1: 'Busy is not broken.', 2: 'The cluster already handled it.' } } },
    ] },

  { id: 'reliability', title: 'SLOs, error budgets and incidents', minutes: 20, bench: 'python', lang: 'python',
    blurb: 'how reliable is enough, and what to do when it is not',
    steps: [
      { say: `<p>An <b>SLI</b> is a measure of service (share of requests that succeed). An <b>SLO</b> is the target (99.9% over 30
          days). What is left, 0.1%, is the <b>error budget</b>: failure you are allowed to spend on releases and risk.</p>`,
        task: 'Work out the minutes of full outage an SLO allows in 30 days, and the share of budget left after some failures.',
        ...fill(S`
def minutes_allowed(slo, days=30):
    ⟪return (1 - slo) * days * 24 * 60¦return 0⟫

def budget_left(slo, total, failed):
    ⟪return 1 - failed / ((1 - slo) * total)¦return 1⟫

print(minutes_allowed(0.999), minutes_allowed(0.9999))
`), ...ask([['minutes_allowed(0.999)', 43.2], ['minutes_allowed(0.99)', 432], ['budget_left(0.999, 1000000, 250)', 0.75], ['budget_left(0.999, 1000000, 2000)', -1, 'Overspent budgets are negative.']]) },
      { say: `<p><b>Burn rate</b> is how fast you spend: error rate divided by the budget rate. At 1 the budget lasts exactly the
          window; at 14.4 about two days. Alerting on burn rate over a long and a short window (from Google's SRE workbook)
          catches real trouble and stops paging soon after it ends.</p>`,
        task: 'Page only when both the 1 hour and 5 minute error rates burn faster than 14.4.',
        ...fill(S`
def page(err_1h, err_5m, slo=0.999):
    budget = 1 - slo
    ⟪return err_1h / budget > 14.4 and err_5m / budget > 14.4¦return err_5m > 0⟫
`), ...ask([['page(0.02, 0.03)', true], ['page(0.02, 0.0005)', false, 'It already stopped: the short window says so.'], ['page(0.001, 0.05)', false, 'A blip: the long window is calm.']]) },
      { say: `<p>In an <b>incident</b>, first stop the harm (roll back, switch off, add room), then find the cause. One person
          coordinates and someone keeps a timeline. Tell users what is known.</p>`,
        quiz: { q: 'Errors began two minutes after your release. You do not yet know why. What first?', options: ['Roll the release back', 'Read the code until you find the bug', 'Wait to see if it clears'], answer: 0,
          why: 'Undoing is quick and safe, and you can investigate in calm.', wrong: { 1: 'Users are failing while you read.', 2: 'The budget is burning.' } } },
      { say: `<p>Afterwards write a <b>blameless postmortem</b>: impact, timeline, causes (usually several), what went well, and
          actions with owners and dates. People acted on what they could see; fix what they could see.</p>`,
        quiz: { q: 'Which action item is best?', options: ['"Be more careful with migrations"', '"CI refuses a migration that drops a column still in use. Owner: database team, by Friday"', '"Retrain the engineer who did it"'], answer: 1,
          why: 'It changes the system, has an owner and can be checked.', wrong: { 0: 'Nothing changes.', 2: 'The next person meets the same trap.' } } },
    ] },

  { id: 'infra-capstone', title: 'capstone: ship it and keep it up', minutes: 35, bench: 'python', lang: 'python',
    blurb: 'a gig night: size it, deploy it, survive a bad release',
    steps: [
      { say: `<p>A ticket page for a gig. At the peak it gets 120 requests a second; one pod of <code>setlist:2</code> handles 40
          safely. You want one spare pod so that losing one does not hurt, on nodes of 1 core and 1024Mi.</p>`,
        task: 'Compute the replicas.',
        ...fill(S`
import math
def replicas(peak, per_pod, spare=1):
    ⟪return math.ceil(peak / per_pod) + spare¦return 1⟫
`), ...ask([['replicas(120, 40)', 4], ['replicas(130, 40)', 5, 'Round up before adding the spare.']]) },
      { say: `<p>Now the manifest, all of it yours: a Deployment <code>setlist</code> and a Service <code>web</code> (port 80).</p>`,
        task: 'Four ready replicas of <code>setlist:2</code>, readiness probe on <code>/ready</code>, memory request and limit, no dip during updates, service answering 200.',
        ...onFile('app.yaml', 'yaml', S`
import minikube
new = open("app.yaml").read()
c = minikube.Cluster(); c.apply(new.replace("setlist:2", "setlist:1")); c.run(20)
c.apply(new); low = 9
for _ in range(60):
    c.tick(); low = min(low, c.ready("setlist"))
c.get_pods()
print("fewest ready:", low, " GET /:", c.request("web"))
def box(): return c.pods[0]["c"]
`, S`
⟪apiVersion: apps/v1
kind: Deployment
metadata:
  name: setlist
spec:
  replicas: 4
  strategy:
    rollingUpdate: {maxSurge: 1, maxUnavailable: 0}
  selector:
    matchLabels: {app: setlist}
  template:
    metadata:
      labels: {app: setlist}
    spec:
      containers:
        - name: web
          image: setlist:2
          readinessProbe:
            httpGet: {path: /ready, port: 8080}
          resources:
            requests: {cpu: 100m, memory: 96Mi}
            limits: {memory: 128Mi}
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector: {app: setlist}
  ports:
    - {port: 80, targetPort: 8080}¦# Deployment, then ---, then Service⟫
`, [['c.ready("setlist")', 4], ['c.request("web")', '200'], ['low', 4, 'Ready pods dipped during the update.'], ['bool(box().get("readinessProbe"))', true, 'Add the readiness probe.'], ['bool(box()["resources"]["requests"]["memory"] and box()["resources"]["limits"]["memory"])', true]], KB) },
      { say: `<p>Release night. Someone ships <code>setlist:crash</code>. Your strategy should have saved you, and the gate should
          say what to do.</p>`,
        task: 'Write <code>gate</code>: run 60 s, and if fewer than all replicas run the new image and are ready, apply the old manifest again and return <code>"rolled back"</code>, else <code>"released"</code>.',
        ...fill(S`
import minikube

def gate(cluster, old, new, want=4):
    cluster.apply(new)
    cluster.run(60)
    ⟪good = [p for p in cluster.pods if p["ready"]
            and p["c"]["image"] in new]
    if len(good) < want:
        cluster.apply(old)
        cluster.run(60)
        return "rolled back"¦⟫
    return "released"
`), ...ask([['(gate(c, old, old.replace("setlist:2", "setlist:crash")), c.ready("setlist"), c.request("web"))', ['rolled back', 4, '200']], ['gate(d, old.replace("setlist:2", "setlist:1"), old)', 'released']],
          { files: KB, setup: S`
import minikube
old = """apiVersion: apps/v1
kind: Deployment
metadata: {name: setlist}
spec:
  replicas: 4
  strategy:
    rollingUpdate: {maxSurge: 1, maxUnavailable: 0}
  selector:
    matchLabels: {app: setlist}
  template:
    metadata:
      labels: {app: setlist}
    spec:
      containers:
        - name: web
          image: setlist:2
          readinessProbe:
            httpGet: {path: /ready, port: 8080}
---
apiVersion: v1
kind: Service
metadata: {name: web}
spec:
  selector: {app: setlist}
  ports:
    - {port: 80, targetPort: 8080}
"""
c = minikube.Cluster(); c.apply(old); c.run(20); d = minikube.Cluster()
` }) },
      { say: `<p>Last, the honest question.</p>`,
        quiz: { q: 'For this one gig page, run by one person, which setup would you defend?', options: ['A managed container or app service, a managed database, the files in code, one alert on errors', 'A self-run Kubernetes cluster in three regions', 'A laptop at the venue'], answer: 0,
          why: 'Use the least machinery that meets the target. Kubernetes earns its cost with many services and people.', wrong: { 1: 'Far more to break and pay for than the page needs.', 2: 'One cable or spill from nothing.' } } },
    ] },
];
