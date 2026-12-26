// Chapter 1: the machine under a service.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';
import { onFile } from './lib.js';

const UNITRUN = S`
import configparser, os
c = configparser.ConfigParser(interpolation=None, strict=False); c.optionxform = str
c.read_string(open("setlist.service").read())
def get(sec, key, d=None): return c.get(sec, key, fallback=d)
def after_exit(code):   # systemd's Restart= rule, simplified to the common values
    r = get("Service", "Restart", "no")
    return r == "always" or (r == "on-failure" and code != 0)
`;

export default [
  { id: 'processes', title: 'processes and signals', minutes: 20, bench: 'python', lang: 'python',
    chapter: 'the machine', chapterNote: 'what a server actually does with your program',
    blurb: 'what a running program is, how it is asked to stop, and what it says when it ends',
    steps: [
      { say: `<p>A <b>server</b> is a computer that runs programs nobody is sitting at, usually Linux. A running program is a
          <b>process</b>. It has a number (its <b>PID</b>) and a parent that started it. It runs as some user, holds memory and has files open.
          When it ends it hands back an <b>exit code</b>: 0 means fine, anything else means it failed. On Linux
          <code>ps aux</code> lists processes and <code>echo $?</code> prints the last exit code.</p>`,
        task: 'Write <code>exit_code(cmd)</code>: run the command as a child process and return its exit code.',
        ...fill(S`
import subprocess, sys

def exit_code(cmd):
    ⟪return subprocess.run(cmd).returncode¦return 0⟫

print(exit_code([sys.executable, "-c", "print('hi')"]))
`), ...ask([['exit_code([sys.executable, "-c", "raise SystemExit(3)"])', 3, 'subprocess.run returns an object with a returncode.'], ['exit_code([sys.executable, "-c", "pass"])', 0]]),
        hints: ['subprocess.run(cmd).returncode'] },
      { say: `<p>To stop a process you send it a <b>signal</b>. <code>SIGTERM</code> says please finish: your program may catch
          it, save its work and leave. <code>SIGKILL</code> (the <code>kill -9</code> one) cannot be caught: the kernel simply
          removes the process, half-written file and all.</p><p>Every deploy tool stops the old version with SIGTERM, waits a
          while, then uses SIGKILL. A server that ignores SIGTERM drops requests at each release.</p>`,
        task: 'Make SIGTERM only set <code>stopping</code>, so the loop finishes the job in hand and takes no new one.',
        ...fill(S`
import signal

stopping = False
done = []

def on_term(number, frame):
    ⟪global stopping
    stopping = True¦raise SystemExit(1)⟫

signal.signal(signal.SIGTERM, on_term)

def work(jobs, interrupt_at):
    for job in jobs:
        ⟪if stopping:
            break¦pass⟫
        if job == interrupt_at:
            signal.raise_signal(signal.SIGTERM)  # a deploy
        done.append(job)
    return done
`), ...ask([['work(["a", "b", "c", "d"], "b")', ['a', 'b'], 'Job b must be finished, c must not be started. The handler sets a flag and returns.']]),
        hints: ['A handler that returns lets the program carry on where it was.'] },
      { say: `<p>A process writes to two streams: <b>stdout</b> for results and <b>stderr</b> for complaints. On a server nobody
          watches either, so something must collect them. That is what logs are.</p>`,
        quiz: { q: 'A service holds unsaved work. It takes 40 s to finish it, and the tool stopping it waits 30 s after SIGTERM. What happens?',
          options: ['The tool waits until the work is done', 'At 30 s it gets SIGKILL and the rest of the work is lost', 'SIGKILL can be caught, so it finishes anyway'], answer: 1,
          why: 'The grace period is a hard limit. Make the work shorter, raise the limit, or make the work safe to redo.',
          wrong: { 0: 'The wait has a fixed length.', 2: 'SIGKILL never reaches your code.' } } },
      { say: `<p><b>Bug hunt.</b> This script runs a backup command and reports success. It reports success even when the backup
          failed, which you find out on the day you need it.</p>`,
        task: 'Make <code>backup</code> return <code>"ok"</code> only on exit code 0, else <code>"failed: "</code> plus what the command wrote to stderr (stripped).',
        ...fill(S`
import subprocess, sys

def backup(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    ⟪if r.returncode != 0:
        return "failed: " + r.stderr.strip()¦⟫
    return "ok"

bad = [sys.executable, "-c", "raise SystemExit('disk full')"]
print(backup(bad))
`), ...ask([['backup(bad)', 'failed: disk full'], ['backup([sys.executable, "-c", "pass"])', 'ok']]) },
    ] },

  { id: 'systemd', title: 'systemd: keeping it running', minutes: 15, bench: 'python', lang: 'python',
    blurb: 'the unit file that starts your service at boot and restarts it when it falls over',
    steps: [
      { say: `<p>You cannot leave a terminal open forever. On most Linux distributions <b>systemd</b> starts services at boot
          and restarts them. It also keeps their output. You describe a service in a <b>unit file</b>. <code>ExecStart</code> is the
          command (with a full path), <code>Restart</code> says when to start it again, <code>User</code> who it runs as.</p>
          <p>Here a small simulation reads your file. On a real machine you would save it in <code>/etc/systemd/system/</code>
          and run <code>systemctl enable --now setlist</code>.</p>`,
        task: 'Complete the unit: restart it when it fails, run it as the user <code>setlist</code>, and start it at boot.',
        ...onFile('setlist.service', 'sh', UNITRUN, S`
[Unit]
Description=gig setlist server
After=network.target

[Service]
ExecStart=/usr/bin/python3 /srv/setlist/app.py
⟪Restart=on-failure
User=setlist¦Restart=no⟫

[Install]
⟪WantedBy=multi-user.target¦# which target should pull this in at boot?⟫
`, [['after_exit(1)', true, 'It crashed: should it come back? Look at Restart=.'],
          ['get("Service", "User", "root")', v => v !== 'root' || 'It still runs as root: a hole in the program is then a hole in the whole machine.'],
          ['get("Install", "WantedBy")', 'multi-user.target', 'The [Install] section needs WantedBy=multi-user.target.']]),
        hints: ['Restart=on-failure and User=setlist go under [Service].'] },
      { say: `<p><code>Restart=on-failure</code> restarts after a non-zero exit, a crash or a timeout, and leaves a clean exit
          alone. <code>Restart=always</code> restarts either way.</p>
          <p>When a service misbehaves: <code>systemctl status setlist</code> shows whether it runs and why it last stopped,
          <code>journalctl -u setlist</code> shows everything it wrote.</p>`,
        quiz: { q: 'The service restarts every two seconds. Where do you look first?', options: ['journalctl -u setlist, at the lines before each exit', 'Reboot the server', 'Set Restart=no and leave it'], answer: 0,
          why: 'A restart loop means it dies for a reason, and the reason is nearly always the last thing it printed.',
          wrong: { 1: 'It will loop again, and you have learned nothing.', 2: 'Now it is down and you still do not know why.' } } },
      { say: `<p>Secrets and settings reach a service through <b>environment variables</b>: named text that a process inherits
          from whoever started it. In a unit: <code>Environment=PORT=8080</code>. The program reads them, so the same code runs
          on your laptop and on the server.</p>`,
        task: 'Make <code>settings</code> read <code>PORT</code> (a number, default 8000) and insist on <code>DB_PATH</code>: raise <code>KeyError</code> without it.',
        ...fill(S`
def settings(env):
    return {
        "port": ⟪int(env.get("PORT", 8000))¦8000⟫,
        "db": ⟪env["DB_PATH"]¦env.get("DB_PATH", "/tmp/x.db")⟫,
    }

print(settings({"DB_PATH": "gigs.db"}))
`), ...ask([['settings({"DB_PATH": "a", "PORT": "9000"})["port"]', 9000, 'Environment values are text: convert.'], ['settings({"DB_PATH": "a"})["port"]', 8000],
          ['raises(lambda: settings({}))', 'KeyError', 'A silent default database is how data gets written to the wrong place.']],
          { setup: 'def raises(f):\n    try: f()\n    except Exception as e: return type(e).__name__\n    return "nothing"' }) },
    ] },

  { id: 'isolation', title: 'cgroups and namespaces', minutes: 18, bench: 'python', lang: 'python',
    blurb: 'the two Linux features that a container is made of',
    steps: [
      { say: `<p>A container is not a small computer. It is an ordinary process with two restrictions. <b>Namespaces</b> limit
          what it can <i>see</i>: its own process list (it believes it is PID 1) and its own network and files.
          <b>Cgroups</b> limit what it can <i>use</i>: so much memory, so much CPU time.</p>`,
        task: 'Simulate a PID namespace: number the processes of one group from 1, in order of their real PID.',
        ...fill(S`
host = [(1, "system"), (812, "web"), (640, "db"), (901, "web")]

def view(group):
    mine = ⟪sorted(pid for pid, g in host if g == group)¦[pid for pid, g in host]⟫
    return {⟪i¦pid⟫: pid for i, pid in enumerate(mine, 1)}

print(view("web"))   # inside number -> real number
`), ...ask([['list(view("web").items())', [[1, 812], [2, 901]], 'Only the web processes, numbered from 1.'], ['list(view("db").items())', [[1, 640]]]]) },
      { say: `<p>A <b>memory limit</b> is strict: cross it and the kernel's out-of-memory killer ends a process in the group with
          SIGKILL. The exit code you then see is usually <b>137</b>, which is 128 plus signal 9.</p>
          <p>A <b>CPU limit</b> is gentle: <code>cpu.max</code> holds a quota and a period in microseconds. After using the quota
          the group is paused until the next period starts. Nothing dies; things get slow.</p>`,
        task: 'Work out how long a job takes on one core under a CPU limit: it runs <code>quota</code> ms, then waits for the next <code>period</code>.',
        ...fill(S`
def wall_ms(work, quota=50, period=100):
    """work = ms of CPU needed, one thread"""
    full, rest = divmod(work, quota)
    if rest == 0:
        ⟪return (full - 1) * period + quota¦return work⟫
    ⟪return full * period + rest¦return work⟫

print(wall_ms(30), wall_ms(120))
`), ...ask([['wall_ms(30)', 30, 'It fits in the first quota.'], ['wall_ms(120)', 220, 'Two full periods, then 20 ms more.'], ['wall_ms(100)', 150]]),
        hints: ['120 ms: 50 then wait to 100, 50 then wait to 200, then 20 more.'] },
      { say: `<p>This is <b>throttling</b>, and it hides well: average CPU use looks low while single requests stall for most of a
          period. The count is in the cgroup's <code>cpu.stat</code> file as <code>nr_throttled</code>.</p>`,
        quiz: { q: 'A container exits with code 137 and nothing in its own log. What is the likeliest story?', options: ['It was killed with SIGKILL, often for passing its memory limit', 'It hit its CPU limit', 'Its code raised an exception'], answer: 0,
          why: '128 + 9. A process killed this way gets no chance to log anything.',
          wrong: { 1: 'A CPU limit slows, it does not kill.', 2: 'An exception would print a trace and usually exit with 1.' } } },
      { say: `<p><b>Trade-off.</b> A live audio effects server answers in 5 ms when idle, but has bursts.</p>`,
        quiz: { q: 'Its replies sometimes take 80 ms, while its CPU graph averages 20%. What do you check?', options: ['Throttling counts, then raise or remove the CPU limit', 'Nothing: 20% means it has plenty of CPU', 'Lower the memory limit'], answer: 0,
          why: 'An average over a minute cannot show a pause of tens of milliseconds.', wrong: { 1: 'The quota is spent per period, not per minute.', 2: 'Memory is not the thing that pauses a process here.' } } },
    ] },
];
