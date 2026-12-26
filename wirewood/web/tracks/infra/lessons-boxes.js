// Chapter 3: containers and clusters. Docker and Kubernetes are simulated by the files beside each step.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';
import { onFile, DK, KB, YML } from './lib.js';

const DRUN = S`
import dockersim
ctx = {"app.py": "v1", "requirements.txt": "flask==3.0.0", ".git/pack": "x", "take.wav": "x"}
df = open("Dockerfile").read()
cache = set()
first = dockersim.build(df, ctx, cache)
dockersim.report(first)
print("-- you edit app.py and build again --")
again = dockersim.build(df, dict(ctx, **{"app.py": "v2"}), cache)
dockersim.report(again)
`;
const CRUN = S`
import miniyaml
doc = miniyaml.load(open("compose.yaml").read())
S = doc.get("services") or {}
def up():
    """a simulated 'docker compose up': db takes a while to be ready"""
    api, db = S["api"], S.get("db", {})
    d = api.get("depends_on") or {}
    waits = isinstance(d, dict) and (d.get("db") or {}).get("condition") == "service_healthy"
    return "api is up" if waits and db.get("healthcheck") else "api crashed: database not ready"
def survives():
    vols = S.get("db", {}).get("volumes") or []
    return any(v.endswith(":/var/lib/postgresql/data") and v.split(":")[0] in (doc.get("volumes") or {}) for v in vols)
print(up()); print("data survives a recreate:", survives())
`;
const KRUN = (file, seconds, more = '') => `import minikube\nc = minikube.Cluster()\nc.apply(open("${file}").read())\nc.run(${seconds})\nc.get_pods()\n${more}`;

export default [
  { id: 'images', title: 'docker: images and layers', minutes: 22, bench: 'python', lang: 'python',
    chapter: 'containers and clusters', chapterNote: 'package it once, run many, and find out why one is broken',
    blurb: 'write a Dockerfile, then make it fast and small',
    steps: [
      { say: `<p>An <b>image</b> is a frozen filesystem plus the command to run. A <b>container</b> is a process started from it.
          A <b>Dockerfile</b> is the recipe: each instruction makes a <b>layer</b>. Docker reuses a layer from its cache when the
          instruction and the files it copies are unchanged; after the first changed layer, everything below is rebuilt.</p>
          <p>Docker is not needed here: <code>dockersim.py</code> pretends, with made-up times and sizes.</p>`,
        task: 'Changing <code>app.py</code> reinstalls every package. Reorder the file so only the last layers rebuild.',
        ...onFile('Dockerfile', 'docker', DRUN, S`
FROM python:3.12-slim
WORKDIR /app
⟪COPY requirements.txt .
RUN pip install -r requirements.txt
COPY app.py .¦COPY . .
RUN pip install -r requirements.txt⟫
CMD ["python", "app.py"]
`, [['again.seconds < 10', true, 'The second build still takes long: copy the list of packages and install before copying the code.'], ['"app.py" in again.files', true, 'The image must contain app.py.']], DK),
        hints: ['COPY requirements.txt . then RUN pip install, then COPY app.py .'] },
      { say: `<p>Everything in the folder can end up in the image: the git history, a 300 MB take, a <code>.env</code> full of
          passwords. A <code>.dockerignore</code> file lists what to leave out, or copy only what you name. A file deleted in a
          later layer is still inside the earlier one.</p>`,
        quiz: { q: 'A Dockerfile copies a key file, uses it, then runs rm on it. Is the image safe to publish?', options: ['No: the key is still in the earlier layer', 'Yes: the file is gone', 'Yes, if the container runs as a normal user'], answer: 0,
          why: 'Layers are additions. Anyone with the image can unpack them.', wrong: { 1: 'Gone from the final view only.', 2: 'The reader unpacks the image; no container needs to run.' } } },
      { say: `<p>Two habits more. A <b>multi-stage build</b> installs things in one stage and copies only the results into a clean
          final one. And a container runs as <b>root</b> unless you say otherwise: add a <code>USER</code>.</p>`,
        task: 'Make the final image small (under 300 MB) and not root. Build in <code>python:3.12</code>, run in <code>python:3.12-slim</code>.',
        ...onFile('Dockerfile', 'docker', DRUN, S`
FROM python:3.12 AS build
COPY requirements.txt .
RUN pip install -r requirements.txt
⟪FROM python:3.12-slim
COPY --from=build requirements.txt .
COPY app.py .
USER 1000¦COPY app.py .⟫
CMD ["python", "app.py"]
`, [['first.mb < 300', true, 'The final image still carries the big base: start a second FROM and copy the results across.'], ['first.user not in ("root", "0")', true, 'It still runs as root.'], ['first.pkgs and "app.py" in first.files', true, 'The final stage needs the installed packages (COPY --from=build) and app.py.']], DK),
        hints: ['A second FROM starts a new image. COPY --from=build requirements.txt . brings the installed result (simplified here).'] },
      { say: `<p><b>Tags</b> are movable names. <code>python:latest</code> today is not the same image next year. Pin a version,
          or for certainty the <b>digest</b> (<code>@sha256:…</code>), and rebuild on purpose to take security fixes.</p>`,
        quiz: { q: 'Which makes two builds a month apart use the same base?', options: ['FROM python:latest', 'FROM python:3.12-slim', 'FROM python:3.12-slim@sha256:<digest>'], answer: 2,
          why: 'Only a digest names exact bytes.', wrong: { 0: 'latest is whatever was pushed last.', 1: 'Better, but the 3.12-slim tag is re-pushed with patches.' } } },
    ] },

  { id: 'compose', title: 'compose: several containers', minutes: 16, bench: 'python', lang: 'python',
    blurb: 'an app and its database, started together from one file',
    steps: [
      { say: `<p><b>Compose</b> describes several containers in one <b>YAML</b> file. YAML is text where indentation makes
          structure: <code>key: value</code>, and <code>-</code> for list items. Never use tabs.</p>
          <p>Services reach each other by service name: the app connects to the host <code>db</code>.</p>`,
        task: 'The app starts before the database is ready. Give <code>db</code> a health check and make <code>api</code> wait for it to be healthy.',
        ...onFile('compose.yaml', 'yaml', CRUN, S`
services:
  api:
    build: .
    ports:
      - "8080:8080"
⟪    depends_on:
      db:
        condition: service_healthy¦    depends_on:
      - db⟫
  db:
    image: postgres:16
⟪    healthcheck:
      test: ["CMD", "pg_isready"]
      interval: 2s¦⟫
`, [['up()', 'api is up', 'A plain depends_on only waits for the container to start, not for the database inside it.']], YML),
        hints: ['depends_on can be a map: db: then condition: service_healthy.'] },
      { say: `<p>A container's own files die with it. Data that must stay goes in a <b>volume</b>, declared at the bottom and
          mounted at the path the program writes to.</p>`,
        task: 'Give the database a named volume <code>pgdata</code> at <code>/var/lib/postgresql/data</code>.',
        ...onFile('compose.yaml', 'yaml', CRUN, S`
services:
  api:
    build: .
  db:
    image: postgres:16
⟪    volumes:
      - pgdata:/var/lib/postgresql/data
volumes:
  pgdata:¦⟫
`, [['survives()', true, 'It needs both: the mount on the db service and the top-level volumes entry.']], YML) },
      { say: `<p>Compose runs on one machine. If the machine dies, so does everything on it.</p>`,
        quiz: { q: 'When is Compose a fine choice for production?', options: ['A small tool on one server, where an hour of downtime is bearable and backups exist', 'A service that must survive a machine failing', 'Never'], answer: 0,
          why: 'Much real software runs like this. A cluster costs time to learn and run.', wrong: { 1: 'That needs a second machine and something to move work to it.', 2: 'Simple is often right.' } } },
    ] },

  { id: 'kube1', title: 'kubernetes 1: pods, deployments, services', minutes: 22, bench: 'python', lang: 'python',
    blurb: 'say what you want, and a loop keeps making it true',
    steps: [
      { say: `<p><b>Kubernetes</b> runs containers across many machines (<b>nodes</b>). You do not tell it what to do; you give it
          <b>manifests</b> saying what should exist, and <b>controllers</b> loop: compare wanted with actual, fix the difference.
          That loop is the whole idea. Write one.</p>`,
        task: 'Make <code>reconcile</code> return the pods that should exist: keep healthy ones, drop dead ones, add new names up to <code>want</code>, remove extras.',
        ...fill(S`
import itertools
numbers = itertools.count(1)

def reconcile(want, pods):
    """pods: list of (name, alive)"""
    ⟪keep = [p for p in pods if p[1]][:want]
    while len(keep) < want:
        keep.append((f"new-{next(numbers)}", True))
    return keep¦return pods⟫
`), ...ask([['len(reconcile(3, []))', 3], ['len(reconcile(3, [("a", True), ("b", False)]))', 3, 'Dead pods do not count.'], ['[p[0] for p in reconcile(3, [("a", True), ("b", False)])][0]', 'a', 'Keep the healthy pods you have.'], ['len(reconcile(1, [("a", True), ("b", True)]))', 1], ['all(p[1] for p in reconcile(2, [("x", False)]))', true]]) },
      { say: `<p>A <b>pod</b> is one or more containers that share an address. A <b>Deployment</b> keeps a number of identical pods.
          Its <code>selector</code> finds its pods by <b>labels</b>. This is a real manifest; <code>minikube.py</code> (a simulation,
          not the minikube tool) runs it.</p>`,
        task: 'Ask for 3 replicas of <code>setlist:1</code>.',
        ...onFile('app.yaml', 'yaml', KRUN('app.yaml', 20), S`
apiVersion: apps/v1
kind: Deployment
metadata:
  name: setlist
spec:
  replicas: ⟪3¦1⟫
  selector:
    matchLabels:
      app: setlist
  template:
    metadata:
      labels:
        app: setlist
    spec:
      containers:
        - name: web
          image: ⟪setlist:1¦setlist:0⟫
          ports:
            - containerPort: 8080
`, [['c.ready("setlist")', 3, 'Look at get pods: the status says what is wrong.']], KB) },
      { say: `<p>Pods come and go, and so do their addresses. A <b>Service</b> is one stable name and address that forwards to
          whichever ready pods match its selector. <code>port</code> is the Service's door; <code>targetPort</code> is the port
          the program listens on.</p>`,
        task: 'Add a Service named <code>web</code> on port 80 that reaches the pods (they listen on 8080).',
        ...onFile('app.yaml', 'yaml', KRUN('app.yaml', 20, 'print("GET web:", c.request("web") if "web" in c.services else "no service")'), S`
apiVersion: apps/v1
kind: Deployment
metadata:
  name: setlist
spec:
  replicas: 2
  selector:
    matchLabels:
      app: setlist
  template:
    metadata:
      labels:
        app: setlist
    spec:
      containers:
        - name: web
          image: setlist:1
---
⟪apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: setlist
  ports:
    - port: 80
      targetPort: 8080¦# the Service goes here⟫
`, [['c.request("web")', '200', '"no endpoints" means the selector matches no ready pod; "connection refused" means the wrong targetPort.']], KB) },
      { say: `<p>Deleting a pod that a Deployment owns does not remove your app.</p>`,
        quiz: { q: 'You delete one of those pods by hand. What happens?', options: ['A replacement is created, with a new name and address', 'You now have one replica fewer for good', 'The same pod restarts with the same address'], answer: 0,
          why: 'The controller sees 1 of 2 and makes another. Change the Deployment to change the count.', wrong: { 1: 'The wanted number is still 2.', 2: 'Pods are replaced, not revived, and addresses are not kept.' } } },
    ] },

  { id: 'kube2', title: 'kubernetes 2: probes, room and rollouts', minutes: 24, bench: 'python', lang: 'python',
    blurb: 'tell the cluster when you are ready, how much you need, and how to replace you',
    steps: [
      { say: `<p>A <b>readiness probe</b> asks: may this pod receive traffic? Failing it only removes the pod from its Services. A
          <b>liveness probe</b> asks: is this process stuck? Failing it <i>restarts</i> the container. Without a readiness probe a
          pod counts as ready the moment it starts, loaded or not.</p>`,
        task: '<code>setlist:slow</code> needs 25 s to start. Give it a readiness probe on <code>/ready</code>, port 8080, and fix the liveness probe that keeps killing it.',
        ...onFile('app.yaml', 'yaml', KRUN('app.yaml', 90), S`
apiVersion: apps/v1
kind: Deployment
metadata:
  name: setlist
spec:
  replicas: 1
  selector:
    matchLabels: {app: setlist}
  template:
    metadata:
      labels: {app: setlist}
    spec:
      containers:
        - name: web
          image: setlist:slow
          livenessProbe:
            httpGet: {path: /healthz, port: 8080}
            initialDelaySeconds: ⟪40¦2⟫
            periodSeconds: 5
⟪          readinessProbe:
            httpGet: {path: /ready, port: 8080}
            periodSeconds: 2¦⟫
`, [['c.pods[0]["restarts"]', 0, 'The liveness probe fires before the program is up, so it is restarted forever.'], ['c.ready("setlist")', 1], ['bool(c.pods[0]["c"].get("readinessProbe"))', true, 'Add a readinessProbe too.']], KB),
        hints: ['initialDelaySeconds must be longer than the start-up. (Real clusters also have startupProbe for this.)'] },
      { say: `<p><b>Requests</b> are what a pod reserves; the scheduler places it only on a node with that much unreserved.
          <b>Limits</b> are the ceiling: over the memory limit means OOMKilled, over the CPU limit means throttled.
          <code>100m</code> is a tenth of a core; <code>128Mi</code> is 128 MiB.</p>`,
        task: 'Four replicas must fit on two nodes of 1 core and 1024Mi each. The program uses 70 MiB.',
        ...onFile('app.yaml', 'yaml', KRUN('app.yaml', 30), S`
apiVersion: apps/v1
kind: Deployment
metadata:
  name: setlist
spec:
  replicas: 4
  selector:
    matchLabels: {app: setlist}
  template:
    metadata:
      labels: {app: setlist}
    spec:
      containers:
        - name: web
          image: setlist:2
          resources:
            requests:
              cpu: ⟪100m¦"1"⟫
              memory: ⟪96Mi¦600Mi⟫
            limits:
              memory: ⟪128Mi¦600Mi⟫
`, [['c.ready("setlist")', 4, 'Pending pods asked for more than any node has left.'], ['all(p["mem"] >= 70 for p in c.pods)', true, 'Request at least what it really uses, or nodes get overfilled.']], KB) },
      { say: `<p>Change the template and the Deployment does a <b>rolling update</b>: new pods appear as old ones leave.
          <code>maxSurge</code> is how many extra may exist; <code>maxUnavailable</code> how many may be missing. A rollout waits
          for new pods to be <i>ready</i>, which is why readiness probes matter.</p>`,
        task: 'Set the strategy so that all 4 stay ready during the update to <code>setlist:2</code>.',
        ...onFile('v2.yaml', 'yaml', S`
import minikube
new = open("v2.yaml").read()
old = new.replace("setlist:2", "setlist:1")
c = minikube.Cluster(); c.apply(old); c.run(20)
c.apply(new); low = 4
for _ in range(60):
    c.tick(); low = min(low, c.ready("setlist"))
c.get_pods(); print("fewest ready during the rollout:", low)
`, S`
apiVersion: apps/v1
kind: Deployment
metadata:
  name: setlist
spec:
  replicas: 4
  strategy:
    rollingUpdate:
      maxSurge: ⟪1¦0⟫
      maxUnavailable: ⟪0¦3⟫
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
`, [['low', 4, 'maxUnavailable is how many old pods may go before new ones are ready.'], ['all(p["c"]["image"] == "setlist:2" for p in c.pods) and len(c.pods) == 4', true, 'The rollout must finish: surge and unavailable cannot both be 0.']], KB) },
      { say: `<p>Keep liveness probes humble.</p>`,
        quiz: { q: 'A liveness probe calls the database. The database slows down. What follows?', options: ['Healthy pods are restarted again and again, making things worse', 'The pods are only removed from the Service', 'Kubernetes restarts the database'], answer: 0,
          why: 'Restarting cannot fix someone else being slow. Liveness should test only the process itself.', wrong: { 1: 'That is what a failed readiness probe does.', 2: 'It acts on the container whose probe failed.' } } },
    ] },

  { id: 'kube3', title: 'kubernetes 3: debugging a broken cluster', minutes: 22, bench: 'python', lang: 'python',
    blurb: 'read the symptoms, find the cause, fix the manifest',
    steps: [
      { say: `<p>Work from the outside in. <code>kubectl get pods</code> gives a status; <code>kubectl describe pod NAME</code> gives
          the <b>events</b>; <code>kubectl logs NAME --previous</code> gives the dead container's last words. Here:
          <code>c.get_pods()</code>, <code>c.describe(name)</code>, <code>c.logs(name)</code>.</p>`,
        task: 'Run it, read, then fix the manifest so <code>web</code> answers 200.',
        ...onFile('app.yaml', 'yaml', KRUN('app.yaml', 60, 'c.describe(c.pods[0]["name"]); c.logs(c.pods[0]["name"])\nprint("GET web:", c.request("web"))'), S`
apiVersion: apps/v1
kind: Deployment
metadata:
  name: setlist
spec:
  replicas: 2
  selector:
    matchLabels: {app: setlist}
  template:
    metadata:
      labels: {app: setlist}
    spec:
      containers:
        - name: web
          image: ⟪setlist:1¦setlst:1⟫
          resources:
            limits: {memory: 128Mi}
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector: {app: ⟪setlist¦set-list⟫}
  ports:
    - {port: 80, targetPort: ⟪8080¦80⟫}
`, [['c.ready("setlist")', 2], ['c.request("web")', '200', 'No endpoints: compare the selector with the labels. Refused: compare targetPort with the port in the logs.']], KB) },
      { say: `<p>Next one. Pods of <code>setlist:hungry</code> die over and over.</p>`,
        task: 'Read the events and give it what it needs, without removing the limit.',
        ...onFile('app.yaml', 'yaml', KRUN('app.yaml', 60, 'c.describe(c.pods[0]["name"])'), S`
apiVersion: apps/v1
kind: Deployment
metadata:
  name: setlist
spec:
  replicas: 2
  selector:
    matchLabels: {app: setlist}
  template:
    metadata:
      labels: {app: setlist}
    spec:
      containers:
        - name: web
          image: setlist:hungry
          resources:
            requests: {memory: ⟪320Mi¦64Mi⟫}
            limits: {memory: ⟪384Mi¦128Mi⟫}
`, [['c.ready("setlist")', 2], ['sum(p["restarts"] for p in c.pods)', 0, 'It was OOMKilled: the limit is below what it uses.'], ['bool(c.pods[0]["c"]["resources"]["limits"].get("memory"))', true, 'Keep a memory limit.'], ['c.pods[0]["mem"] >= 300', true, 'Raise the request to match what it really uses.']], KB) },
      { say: `<p>Each status points somewhere.</p>`,
        quiz: { q: 'A pod shows CrashLoopBackOff. What does that mean?', options: ['The container keeps exiting, and the wait before each restart grows', 'The image cannot be downloaded', 'No node has room'], answer: 0,
          why: 'Read the previous logs: the program says why it stopped.', wrong: { 1: 'That is ImagePullBackOff.', 2: 'That pod would stay Pending.' } } },
      { say: `<p>A rollout to a broken image stops half way, and with sensible settings the old pods keep serving. Undo it with
          <code>kubectl rollout undo deployment/setlist</code>.</p>`,
        task: 'Write <code>diagnose</code>, your own first-response table.',
        ...fill(S`
def diagnose(status, ready, endpoints):
    """one of: image, app, memory, capacity, probe, selector, ok"""
    ⟪if status == "ImagePullBackOff": return "image"
    if status == "CrashLoopBackOff": return "app"
    if status == "OOMKilled": return "memory"
    if status == "Pending": return "capacity"
    if not ready: return "probe"
    if endpoints == 0: return "selector"¦⟫
    return "ok"
`), ...ask([['diagnose("ImagePullBackOff", False, 0)', 'image'], ['diagnose("CrashLoopBackOff", False, 0)', 'app'], ['diagnose("OOMKilled", False, 0)', 'memory'], ['diagnose("Pending", False, 0)', 'capacity'], ['diagnose("Running", False, 0)', 'probe', 'Running but not ready: the readiness probe fails.'], ['diagnose("Running", True, 0)', 'selector'], ['diagnose("Running", True, 2)', 'ok']]) },
    ] },
];
