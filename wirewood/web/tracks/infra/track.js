// infra: the ground services stand on. Docker, Kubernetes and Terraform are not needed: sims.js holds
// small Python stand-ins that read the real file formats.
import { pythonBench } from '../../core/benches/python.js';
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';
import { fileBench, onFile, KB, DK } from './lib.js';
import machine from './lessons-machine.js';
import wire from './lessons-wire.js';
import boxes from './lessons-boxes.js';
import run from './lessons-run.js';

const puzzle = (id, title, say, task, src, list, hints, opts) => ({ id: 'infra-' + id, title, bench: 'python', lang: 'python', say, task, ...fill(src), ...ask(list, opts), hints });

export default {
  id: 'infra', name: 'infrastructure', tagline: 'servers, networks, containers, clusters, and keeping them up', glyph: '▤', color: '#9fc3c9', ink: '#0f1a1c', order: 40, hp: 10,
  lang: 'python',
  about: '<p>What your program runs on once it leaves your laptop: Linux, the network, containers, Kubernetes, the cloud, and the habits that keep a service up. Docker, Kubernetes and Terraform are simulated by small Python files you can read; the files you write use the real formats.</p>',
  benches: { python: pythonBench({ seconds: 15 }), file: fileBench({ seconds: 15 }) },
  lessons: [...machine, ...wire, ...boxes, ...run],
  playground: { bench: 'python', lang: 'python', file: 'sketch.py', about: 'Plain Python: try the arithmetic of subnets, budgets and replicas.',
    starter: 'import ipaddress\n\nnet = ipaddress.ip_network("10.0.0.0/22")\nfor s in net.subnets(new_prefix=24):\n    print(s, s.num_addresses)\n' },
  puzzles: [
    puzzle('subnet', 'no overlaps', '<p>Two networks that overlap cannot be joined.</p>', 'Say whether two CIDR blocks share any address.',
      S`
import ipaddress
def overlap(a, b):
    ⟪return ipaddress.ip_network(a).overlaps(ipaddress.ip_network(b))¦return a == b⟫
`, [['overlap("10.0.0.0/16", "10.0.4.0/24")', true], ['overlap("10.0.0.0/24", "10.0.1.0/24")', false]], ['The ipaddress module knows.']),
    puzzle('backoff', 'try again, politely', '<p>A thousand clients retrying at once can keep a service down.</p>', 'Delays for retries 0..n-1: double from <code>base</code>, never above <code>cap</code>. (Real clients add random jitter too.)',
      S`
def delays(n, base=1, cap=30):
    ⟪return [min(cap, base * 2 ** i) for i in range(n)]¦return [base] * n⟫
`, [['delays(7)', [1, 2, 4, 8, 16, 30, 30]]], ['min(cap, base * 2 ** i)']),
    puzzle('chain', 'how available is the chain', '<p>A request needs every part in a line; copies side by side need only one.</p>', 'Availability of parts in series, and of <code>n</code> independent copies.',
      S`
import math
def series(parts):
    ⟪return math.prod(parts)¦return min(parts)⟫
def copies(a, n):
    ⟪return 1 - (1 - a) ** n¦return a⟫
`, [['series([0.99, 0.99])', 0.9801], ['copies(0.99, 2)', 0.9999]], ['Multiply chances of working; for copies, multiply chances of failing.']),
    puzzle('ring', 'who owns this key', '<p>Plain <code>hash % n</code> moves almost every key when n changes. Rendezvous hashing picks the server with the highest score for the key.</p>', 'Implement <code>owner(key, servers)</code> using <code>score</code>.',
      S`
import hashlib
def score(key, s):
    return hashlib.sha256(f"{key}/{s}".encode()).digest()
def owner(key, servers):
    ⟪return max(servers, key=lambda s: score(key, s))¦return servers[len(key) % len(servers)]⟫
`, [['all(owner(str(k), ["a","b","c"]) == owner(str(k), ["a","b"]) for k in range(200) if owner(str(k), ["a","b","c"]) != "c")', true, 'Removing c must move only the keys c owned.'], ['len({owner(str(k), ["a","b","c"]) for k in range(200)})', 3]], ['max with a key function.']),
  ],
  tests: [{ name: 'the file bench puts your file beside main.py', run: async () => typeof fileBench === 'function' && !!KB['minikube.py'] && !!DK['dockersim.py'] && typeof onFile === 'function' }],
  links: [
    ['systemd service units', 'https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html'],
    ['Linux control groups v2', 'https://docs.kernel.org/admin-guide/cgroup-v2.html'],
    ['Dockerfile reference', 'https://docs.docker.com/reference/dockerfile/'],
    ['Compose file reference', 'https://docs.docker.com/reference/compose-file/'],
    ['Kubernetes concepts', 'https://kubernetes.io/docs/concepts/'],
    ['Debugging applications on Kubernetes', 'https://kubernetes.io/docs/tasks/debug/debug-application/'],
    ['Terraform language', 'https://developer.hashicorp.com/terraform/language'],
    ['IAM policy evaluation', 'https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html'],
    ['Google SRE books', 'https://sre.google/books/'],
  ],
};
