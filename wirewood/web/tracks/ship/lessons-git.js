// ship, chapter 2 "further git": what a commit is made of, undoing, tidying, looking for the bad commit,
// working with other people, and the guards around a repository. Every step runs on the little git
// (git.js + git-deep.js + git-team.js); no DOM here, so node can run the solutions too.
import { G, startWorld } from './run.js';
import { treeOf, short, isAncestor } from './git.js';
import { blobId, treeId, PROGRAMS } from './git-deep.js';
import { theirRepo, openPr, treeAt } from './git-team.js';

const not = r => r.error ? `It stopped at line ${r.line}: ${r.error.split('\n')[0]}` : null;
const msgs = (w, b = 'main') => [...G.ancestors(w, w.branches[b])].map(id => w.commits[id]).sort((a, b2) => a.n - b2.n).map(c => c.msg);
const text = (tree, p = 'song.txt') => (tree && tree[p]) || '';
const remote = (r, b = 'main', name = 'you/glimmer') => { const p = G.repo(r.w, name); return p && p.branches[b]; };
/** the short id of a commit in a step's starting world, by its message (for the solutions and hints) */
const idIn = (pre, msg) => { const w = startWorld({ pre }); return short(Object.values(w.commits).find(c => c.msg === msg).id); };

export const SONG2 = `git init
echo "a quiet loop at 92 bpm" > song.txt
echo "kick on one, hat on the ands" >> song.txt
echo "end on a long chord" >> song.txt
git add song.txt
git commit -m "first sketch"
echo "# glimmer" > README.md
git add README.md
git commit -m "a readme"
`;
export const ONLINE2 = SONG2 + `gh repo create glimmer --private
git remote add origin https://github.com/you/glimmer.git
git push -u origin main
`;

// ------------------------------------------------------------------ 1 objects

const THREE = SONG2 + `echo "a louder loop at 92 bpm" > song.txt
echo "kick on one, hat on the ands" >> song.txt
echo "end on a long chord" >> song.txt
git add song.txt
`;
const ADRIFT = SONG2 + `git switch --detach HEAD~1
echo "end on a slow, slow chord" > ending.txt
git add ending.txt
git commit -m "a slower ending"
`;

const objects = {
  id: 'objects', title: 'what a commit is made of', minutes: 16, bench: 'git',
  chapter: 'further git',
  chapterNote: 'open the .git folder, undo anything, tidy a history, find the commit that broke it, and work with other people',
  blurb: 'blobs, trees, commits, refs, HEAD and the index: the few parts everything else in git moves around',
  steps: [
    {
      say: `<p>You can commit, branch and push. Sooner or later git does something you didn't expect, and the
        way out is knowing what it keeps. It's less than you'd think: a cupboard of numbered things, and a few
        names pointing at them.</p>
        <p>The first kind of thing is the text of one file. git calls it a <b>blob</b>, and its number is worked
        out from the text and nothing else. <code>git hash-object song.txt</code> prints that number, 40
        characters from 0 to 9 and a to f.</p>`,
      task: `Make <code>copy.txt</code> with <code>cp song.txt copy.txt</code>, and a third file whose text is a little different. Then print the number of all three with one <code>git hash-object</code>.`,
      pre: SONG2,
      code: `git hash-object song.txt\n# your turn: copy.txt, a third file, and all three numbers\n`,
      check: r => {
        if (not(r)) return not(r);
        const f = r.w.files, others = Object.keys(f).filter(p => !['song.txt', 'copy.txt', 'README.md'].includes(p));
        if (f['copy.txt'] == null) return 'There is no copy.txt yet: cp song.txt copy.txt.';
        if (f['copy.txt'] !== f['song.txt']) return 'copy.txt and song.txt hold different text now. Copy it again, and change the third file instead.';
        if (!others.length) return 'Two files so far. Make a third one, for example echo "a quiet loop at 93 bpm" > other.txt.';
        const p = others.find(o => f[o] !== f['song.txt'] && G.said(r, blobId(f[o])));
        if (!p) return `I don't see the number of ${others[0]} in the output (or its text is the same as song.txt). Print it with git hash-object.`;
        return String(r.output).split(blobId(f['song.txt'])).length > 2 ? true : 'Print the number of copy.txt too, so you can hold it next to the one of song.txt.';
      },
      hints: ['<code>git hash-object</code> takes several file names, with spaces between them.'],
      solution: `git hash-object song.txt\ncp song.txt copy.txt\necho "a quiet loop at 93 bpm" > other.txt\ngit hash-object song.txt copy.txt other.txt\n`,
    },
    {
      say: `<p>Same text, same number, whatever the file is called and whoever made it. Change one letter and the
        whole number changes. So the number is a name you can check: git can always tell whether what it stored
        is still what you gave it.</p>
        <p>The other two kinds build on that. A <b>tree</b> is one folder: a list of names, each with the number
        of a blob or of another tree. A <b>commit</b> is a short text that holds the number of one tree, the
        number of the commit before it (its <b>parent</b>), who made it, when, and your message.</p>
        <p><code>git cat-file -p</code> prints any of them (<code>-p</code> for pretty). It needs to know which:
        <code>HEAD</code> is the commit you're on, <code>HEAD^{tree}</code> is that commit's tree, and
        <code>HEAD:song.txt</code> is the file as that commit has it.</p>`,
      task: `Walk down from the commit to the words: print the commit, then its tree, then <code>song.txt</code> inside it.`,
      pre: SONG2,
      code: `git cat-file -p HEAD\n# your turn: the tree, then the file\n`,
      check: r => {
        if (not(r)) return not(r);
        const t = G.headTree(r.w), o = String(r.output);
        if (!o.includes('tree ' + treeId(t))) return 'Keep the first line: the commit names its tree, and that is where you go next.';
        if (!/100644 blob [0-9a-f]{40}\tsong\.txt/.test(o)) return 'The commit is there. Now its tree: git cat-file -p with HEAD^{tree}, or with the number on the "tree" line.';
        return o.includes('\n' + text(t).trim()) ? true : 'You have the tree. The last step down is the file: git cat-file -p HEAD:song.txt.';
      },
      hints: ['The three lines differ only in their last word.', 'You can also paste a number from the output: <code>git cat-file -p</code> and the 40 characters.'],
      solution: `git cat-file -p HEAD\ngit cat-file -p HEAD^{tree}\ngit cat-file -p HEAD:song.txt\n`,
    },
    {
      say: `<p>The commit says "this tree", and the tree lists the whole folder. So a commit is a snapshot, and
        <code>git diff</code> is worked out on the spot by holding two snapshots side by side.</p>
        <p><code>git ls-tree</code> prints the tree of any commit. <code>HEAD~1</code> means "one commit before
        HEAD". Here the last commit only added a readme.</p>`,
      pre: SONG2,
      code: `git ls-tree HEAD~1\ngit ls-tree HEAD\n`,
      quiz: { q: 'Run it and look at song.txt in both trees. A repository has 300 commits, and a 5 MB sample in it was added once and never touched. How often is the sample stored?',
        options: ['300 times, once in each snapshot', 'once: all those trees name the same blob', 'once, plus 299 small lists of changes'], answer: 1,
        why: 'The number depends only on the contents, so an unchanged file is the same blob in every tree. That is how whole snapshots stay cheap.',
        wrong: { 0: 'Every snapshot does list the sample, but only by its number. The two trees here show the same number for song.txt.',
          2: 'There is nothing to list, since it never changed. And what git keeps is the contents themselves; the differences you read in git diff are worked out when you ask.' } },
    },
    {
      say: `<p>Nobody wants to type 40 characters, so there are names. A branch is a small text file with one
        number in it: the commit it points at. git calls such a name a <b>ref</b> (reference). They live in
        <code>.git/refs/heads/</code>. A tag is the same, in <code>.git/refs/tags/</code>, only it never moves.</p>
        <p><b>HEAD</b> is one more file, <code>.git/HEAD</code>, and it says where you are. Mostly it holds the
        name of a branch, and that branch holds the number.</p>
        <p>(In a repository that has been around for a while, git may gather many refs into one file,
        <code>.git/packed-refs</code>. <code>git rev-parse main</code> finds the number either way.)</p>`,
      task: `Print <code>.git/HEAD</code>, and the file of the branch it names. Then make a branch called <code>night</code> (don't switch to it) and print its file too.`,
      pre: SONG2,
      code: `cat .git/HEAD\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, o = String(r.output), id = w.branches.main;
        if (!o.includes('ref: refs/heads/main')) return 'Print .git/HEAD while you are on main: it should say ref: refs/heads/main.';
        if (!w.branches.night) return 'There is no branch called night yet: git branch night makes one without switching.';
        if (!/cat \.git\/refs\/heads\/night/.test(o)) return 'Now look inside the new branch: cat .git/refs/heads/night.';
        if (!/cat \.git\/refs\/heads\/main/.test(o)) return 'Print the file of main as well, to compare: cat .git/refs/heads/main.';
        return w.branches.night === id ? true : 'night points somewhere else than main. Make it before you commit anything.';
      },
      hints: ['HEAD says <code>refs/heads/main</code>. That is a path inside <code>.git/</code>.'],
      solution: `cat .git/HEAD\ncat .git/refs/heads/main\ngit branch night\ncat .git/refs/heads/night\n`,
    },
    {
      say: `<p>Two files with the same number: that is all a new branch costs, however big the project is. When you
        commit, git writes the commit and then puts its number in the file of the branch you're on.</p>
        <p>One part is left. The staging area is a real thing as well, a file called <b>the index</b>: the list
        of files for the <i>next</i> commit. So one file can exist in three versions at once: in the last commit,
        in the index, and in your folder.</p>
        <ul><li><code>git diff</code> compares your folder with the index: what you haven't added yet.</li>
        <li><code>git diff --cached</code> compares the index with the last commit: what a commit would take.</li></ul>`,
      task: `The louder first line is already added. Now change <code>song.txt</code> once more without adding it, show both diffs, and commit. The commit must hold the louder line and leave your newest change in the folder.`,
      pre: THREE,
      code: `git status\n# your turn: one more change, git diff, git diff --cached, git commit\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, h = text(G.headTree(w)), f = w.files['song.txt'] || '';
        if (msgs(w).length < 3) return 'No new commit yet. git commit -m "..." takes what is in the index, so there is no need to add anything.';
        if (!h.includes('a louder loop')) return 'The new commit doesn\'t have the louder line in it. That line was in the index: commit it as it is.';
        if (h === f) return 'Your last change went into the commit too (or you made none). Change song.txt after the add, and commit without -a.';
        if (!G.said(r, 'diff --cached')) return 'Look at both sides before you commit: git diff, and git diff --cached.';
        return true;
      },
      hints: ['<code>echo "and a bell at the end" >> song.txt</code> changes the folder and nothing else.', '<code>git commit -am</code> would add everything first. Use plain <code>-m</code> here.'],
      solution: `git status\necho "and a bell at the end" >> song.txt\ngit diff\ngit diff --cached\ngit commit -m "louder"\ngit status\n`,
    },
    {
      say: `<p>Now a trap with a frightening name. If you switch to a commit instead of a branch, to look at an old
        version, HEAD holds a number and no branch name. git calls that a <b>detached HEAD</b>. Looking around is
        fine. But a commit made there belongs to no branch, and once you walk away no name leads to it.</p>
        <p>That has just happened: somebody looked at the first sketch, had an idea, and committed it. HEAD is
        still on that commit.</p>`,
      task: `Keep the idea: give the commit you are on a branch called <code>slow-end</code>. Then go back to <code>main</code>, which must stay as it was.`,
      pre: ADRIFT,
      code: `git status\ngit log --oneline --all\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w;
        if (!w.branches['slow-end']) return 'There is no branch called slow-end yet. git switch -c slow-end makes one right where you are.';
        if (!msgs(w, 'slow-end').includes('a slower ending')) return 'slow-end exists, but the slower ending isn\'t on it. Make the branch while HEAD is still on that commit, before you switch to main.';
        if (msgs(w).includes('a slower ending')) return 'main has the idea now too. It should stay as it was: only name the commit, don\'t merge it.';
        return w.head === 'main' && !w.detached ? true : 'The idea is safe. Finish by going back: git switch main.';
      },
      hints: ['Making a branch puts a name on the commit you\'re standing on.'],
      solution: `git status\ngit log --oneline --all\ngit switch -c slow-end\ngit switch main\ngit log --oneline --all\n`,
    },
  ],
  outro: `Blobs, trees and commits, numbered by what they hold; branches, tags and HEAD, which are names; and the index in between. Every command from here on moves a name or writes a new object. Old objects are left alone, and that is why the next lesson can undo so much.`,
};

// ------------------------------------------------------------------ 2 undo

const MESS = SONG2 + `echo "a terrible idea" > song.txt
echo "a delay that listens" >> README.md
echo "half-finished" > ideas.txt
git add README.md ideas.txt
`;
const WIPS = SONG2 + `echo "bell on bar four" >> song.txt
git commit -am "wip"
echo "bell a little lower" >> song.txt
git commit -am "wip again"
echo "bell with a long tail" >> song.txt
git commit -am "ok now it works"
`;
const PUSHED_BAD = ONLINE2 + `echo "gain 40" > mix.txt
git add mix.txt
git commit -m "much louder"
echo "how to play it: slowly" >> README.md
git commit -am "how to play it"
git push
`;
const OOPS = SONG2 + `echo "bell on bar four" >> song.txt
git commit -am "a bell"
echo "strings under the chord" >> song.txt
git commit -am "strings"
git reset --hard HEAD~2
`;
const GONE = SONG2 + `git switch -c choir
echo "eight voices, no words" > choir.txt
git add choir.txt
git commit -m "a choir"
echo "the last one breathes in" >> choir.txt
git commit -am "the last breath"
git switch main
echo "played it for sol" >> README.md
git commit -am "a note"
git branch -D choir
`;

const undo = {
  id: 'undo', title: 'undoing things', minutes: 17, bench: 'git',
  blurb: 'restore, reset, revert, amend and the reflog: which one for which mistake',
  steps: [
    {
      say: `<p>There is no single undo in git, since there are several places a mistake can be in. Ask first:
        <i>where is it now?</i> In my folder, in the index, in a commit only I have, or in one other people have?</p>
        <p>For the first two there is <code>git restore</code>:</p>
        <ul><li><code>git restore song.txt</code> puts the file in your folder back to what the index has.
        Changes you never added are gone for good: git never saw them.</li>
        <li><code>git restore --staged README.md</code> takes a file back out of the next commit. Your folder
        keeps the change.</li></ul>`,
      task: `<code>song.txt</code> holds a terrible idea: throw it away. <code>ideas.txt</code> was added too early: take it out of the next commit but keep the file. Then commit the readme.`,
      pre: MESS,
      code: `git status\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, h = G.headTree(w);
        if (w.files['song.txt'] == null || w.files['song.txt'].includes('terrible')) return 'song.txt still holds the terrible idea: git restore song.txt.';
        if (h['ideas.txt'] != null) return 'ideas.txt went into the commit. Take it out of the index first: git restore --staged ideas.txt.';
        if (w.files['ideas.txt'] == null) return 'ideas.txt is gone from your folder. --staged leaves the folder alone; without it, or with rm, you lose the file.';
        if (w.index['ideas.txt'] != null) return 'ideas.txt is still waiting for the next commit: git restore --staged ideas.txt.';
        return text(h, 'README.md').includes('listens') ? true : 'Now commit the readme: it is already added, so git commit -m "..." is enough.';
      },
      hints: ['Read what <code>git status</code> prints: it names the command for each list.'],
      solution: `git status\ngit restore song.txt\ngit restore --staged ideas.txt\ngit commit -m "say what it does"\ngit status\n`,
    },
    {
      say: `<p>A commit that you haven't pushed is still only yours, so you can change your mind about it.
        <code>git reset</code> moves the branch you're on to another commit. What happens to the work in between
        depends on one word:</p>
        <ul><li><code>--soft</code>: only the branch moves. The work is all in the index, ready to commit.</li>
        <li><code>--mixed</code> (what you get if you say nothing): the index moves too. The work is in your
        folder, not added.</li>
        <li><code>--hard</code>: your folder moves too. The work is gone from sight, and changes you had not
        committed are gone for good.</li></ul>
        <p>And for the very last commit there is a short way: <code>git commit --amend -m "..."</code> replaces it
        with a new one, with whatever is in the index and the message you give.</p>`,
      task: `The last three commits are one idea, saved in a hurry. Make them one commit with a message that says what it is. The song itself must not change.`,
      pre: WIPS,
      code: `git log --oneline\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, m = msgs(w), s = text(G.headTree(w));
        if (!s.includes('long tail')) return (w.files['song.txt'] || '').includes('long tail') ? 'The branch moved and the work is waiting: commit it.' : 'The bell is gone from the song. --hard threw it out of your folder; use --soft, which keeps all of it in the index.';
        if (m.length > 3) return `main has ${m.length} commits. I'd like three: the two old ones, and one for the bell.`;
        if (m.length < 3) return `main has only ${m.length} commit${m.length === 1 ? '' : 's'}: you went back too far. Three commits back is HEAD~3.`;
        return /wip|ok now/i.test(m[2]) ? 'One commit, good. Now give it a message that will still say something in a year.' : true;
      },
      hints: ['Three commits back is <code>HEAD~3</code>.', '<code>git reset --soft HEAD~3</code>, then one <code>git commit -m</code>.'],
      solution: `git log --oneline\ngit reset --soft HEAD~3\ngit commit -m "a bell with a long tail on bar four"\ngit log --oneline\n`,
    },
    {
      say: `<p>Once a commit is pushed, other people may have it, and moving your branch back doesn't take it out of
        their folders. So you don't remove it, you add its opposite. <code>git revert COMMIT</code> makes a new
        commit that undoes what that one did and leaves everything since then alone.</p>
        <p>(Real git opens your editor to let you change the message. <code>--no-edit</code> keeps the one it
        suggests.)</p>`,
      task: `"much louder" is on GitHub and it hurts. Undo that commit only, and push. "how to play it" stays.`,
      pre: PUSHED_BAD,
      code: `git log --oneline\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, m = msgs(w), h = G.headTree(w);
        if (!m.includes('much louder')) return 'The commit is gone from your history, but GitHub and everyone else still have it. Leave it where it is and add its opposite: git revert.';
        if (h['mix.txt'] != null) return 'mix.txt is still there with its gain of 40. The commit to revert is HEAD~1 (check with git log --oneline).';
        if (!text(h, 'README.md').includes('slowly')) return 'The "how to play it" line is gone too. Revert only the commit "much louder".';
        return remote(r) === w.branches.main ? true : 'Reverted here, but not on GitHub yet: git push.';
      },
      hints: ['It is the one before the last: <code>HEAD~1</code>.'],
      solution: `git log --oneline\ngit revert --no-edit HEAD~1\ngit push\ngit log --oneline\n`,
    },
    {
      quiz: { q: 'Yesterday you pushed a commit to main that breaks saving. Two friends have pulled since. You want main to work again, now. What do you do?',
        options: ['git reset --hard HEAD~1, then git push --force', 'git revert that commit, then git push', 'git commit --amend, then git push', 'delete the repository on GitHub and push a clean one'], answer: 1,
        why: 'A revert is an ordinary new commit. Your friends pull it like any other, and the history says what happened.',
        wrong: { 0: 'main would look clean on GitHub, but your friends still have the bad commit. Their next pull mixes the two histories, and the commit may well come back.',
          2: 'Amend makes a different commit in its place. GitHub refuses the push, since its main has a commit yours doesn\'t. Forcing it gives the same trouble as a reset.',
          3: 'Issues, releases and everyone\'s link go with it, and your friends still have the old history.' } },
      say: `<p>So the line between reset and revert is the push: rewrite what is yours, add to what is shared.</p>`,
    },
    {
      say: `<p>Now the safety net. Every time HEAD moves, git writes down where it was. That diary is the
        <b>reflog</b>, and <code>git reflog</code> prints it, newest first. <code>HEAD@{1}</code> means "where HEAD
        was one move ago", and it works anywhere a commit does.</p>
        <p>Somebody just typed <code>git reset --hard HEAD~2</code> and meant something else. Two commits are gone
        from the log.</p>`,
      task: `Get "a bell" and "strings" back on <code>main</code>, as they were.`,
      pre: OOPS,
      code: `git log --oneline\ngit reflog\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const m = msgs(r.w);
        if (m.join() === 'first sketch,a readme,a bell,strings') return true;
        if (m.includes('a bell') && !m.includes('strings')) return 'You have the bell, but not the strings. Go one line further up the reflog: the commit just before the reset.';
        return m.length > 4 ? `main has ${m.length} commits now. You don't need new ones: move main back to where it was.` : 'Not back yet. In the reflog, look at the line under the reset: that is where main was.';
      },
      hints: ['The newest line of the reflog is the reset itself, <code>HEAD@{0}</code>. The line under it is what you had.', 'A reset can go forwards as well: <code>git reset --hard HEAD@{1}</code>.'],
      solution: `git log --oneline\ngit reflog\ngit reset --hard HEAD@{1}\ngit log --oneline\n`,
    },
    {
      say: `<p>The same diary finds a deleted branch. Deleting a branch deletes its name; the commits stay in the
        cupboard. You only need a number to hang a new name on, and the reflog has it, since HEAD was there once:
        <code>git branch NAME NUMBER</code>.</p>`,
      task: `The branch <code>choir</code> was deleted, both of its commits unmerged. Bring it back whole, and leave <code>main</code> alone.`,
      pre: GONE,
      code: `git branch\ngit reflog\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w;
        if (!w.branches.choir) return 'No branch called choir yet: git branch choir, and after it the number of its last commit.';
        const m = msgs(w, 'choir');
        if (m.includes('a note')) return 'choir points at main\'s newest commit now. It needs a line from further down the reflog.';
        if (!m.includes('the last breath')) return m.includes('a choir') ? 'Half of it: "the last breath" is missing. Take the newest of its two commits; the older one comes along as its parent.' : 'That commit is older than the choir. Look for "the last breath" in the reflog.';
        return msgs(w).includes('a choir') ? 'The choir is in main now as well. Only the name was asked for.' : true;
      },
      hints: ['Look for the line <code>commit: the last breath</code>, and copy the number at its start.', 'The name in the middle works too: <code>HEAD@{2}</code>, or whichever line it is.'],
      solution: `git branch\ngit reflog\ngit branch choir HEAD@{2}\ngit log --oneline choir\n`,
    },
  ],
  outro: `Folder and index: restore. Your own commits: reset or amend. Shared commits: revert. And when a commit seems lost: the reflog. It has limits: it lives only in this copy of the repository, git clears lines older than some months (by default 90 days, 30 for commits nothing leads to), and it can't bring back what you never committed. So commit early. You can tidy afterwards, and that comes next.`,
};

// ------------------------------------------------------------------ 3 tidy

const APART = SONG2 + `git switch -c reverb
echo "a long hall" > reverb.txt
git add reverb.txt
git commit -m "a reverb"
echo "decay 6 s" >> reverb.txt
git commit -am "longer decay"
git switch main
echo "license: MIT" > LICENSE
git add LICENSE
git commit -m "a license"
git switch reverb
`;
const ROUGH = SONG2 + `git switch -c verse
echo "verse: only the bell" > verse.txt
git add verse.txt
git commit -m "add a verse"
echo "bridge: hum" > bridge.txt
git add bridge.txt
git commit -m "add a bridge"
echo "verse: only the bell, twice" > verse.txt
git commit -am "oops, twice"
echo "testing 123" > scrap.txt
git add scrap.txt
git commit -m "asdf"
`;
const ROUGH_LIST = () => { const i = m => idIn(ROUGH, m); return `pick ${i('add a verse')} add a verse\nfixup ${i('oops, twice')} oops, twice\npick ${i('add a bridge')} add a bridge\ndrop ${i('asdf')} asdf\n`; };
const CLASH = SONG2 + `git switch -c dub
echo "a quiet loop at 70 bpm" > song.txt
echo "kick on one, hat on the ands" >> song.txt
echo "end on a long chord" >> song.txt
git commit -am "slower"
git switch main
echo "a warm loop at 92 bpm" > song.txt
echo "kick on one, hat on the ands" >> song.txt
echo "end on a long chord" >> song.txt
git commit -am "warmer"
`;
const CLASH_DUB = CLASH + `git switch dub\n`;
const BACKPORT = SONG2 + `git switch -c release-1
git switch main
echo "granular mode, half built" > grains.txt
git add grains.txt
git commit -m "start of granular mode"
echo "gain 0.5" > mix.txt
git add mix.txt
git commit -m "fix: don't clip at full volume"
echo "granular mode, nearly" > grains.txt
git commit -am "more granular mode"
`;
const mark = s => /^<{7}|^={7}$|^>{7}/m.test(s || '');

const tidy = {
  id: 'tidy', title: 'rebase, conflicts, cherry-pick', minutes: 20, bench: 'git',
  blurb: 'move your commits onto the newest main, clean up a rough history, settle a real conflict',
  steps: [
    {
      say: `<p>You started a branch, and meanwhile <code>main</code> went on. A merge would join the two with an
        extra commit. The other way is to act as if you had started today: take each commit on your branch and
        make it again on top of the newest <code>main</code>. That is a <b>rebase</b>: your commits get a new base.</p>
        <p>You stand on your own branch and name the one to build on: <code>git rebase main</code>.</p>`,
      task: `You're on <code>reverb</code>. Put its two commits on top of <code>main</code>, then bring them into main. The history should be one straight line.`,
      pre: APART,
      code: `git log --oneline --all --graph\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, m = msgs(w);
        if (G.merges(w).some(c => isAncestor(w, c.id, w.branches.main) || isAncestor(w, c.id, w.branches.reverb))) return 'There is a merge commit in the history. Start again with git rebase main while you\'re on reverb.';
        if (!isAncestor(w, w.commits && Object.values(w.commits).find(c => c.msg === 'a license').id, w.branches.reverb || w.branches.main)) return 'reverb still starts from the old main: git rebase main, while you\'re on reverb.';
        if (!m.includes('longer decay')) return 'reverb sits on top of main now. main itself hasn\'t moved: git switch main, then git merge reverb.';
        return m.length === 5 ? true : `main has ${m.length} commits; I expected five in one line.`;
      },
      hints: ['First <code>git rebase main</code>, and look at the picture.', 'Then <code>git switch main</code> and <code>git merge reverb</code>. There is nothing to combine, so main just moves forward (a "fast-forward").'],
      solution: `git log --oneline --all --graph\ngit rebase main\ngit switch main\ngit merge reverb\ngit log --oneline --graph\n`,
    },
    {
      say: `<p>Look at the numbers of the two reverb commits before and after. They changed. A commit's number is
        worked out from its contents and its parent, so a rebased commit is a <i>new</i> commit that looks like the
        old one. The old ones are still in the cupboard, and the reflog knows them.</p>`,
      quiz: { q: 'You and sol both work on the branch reverb, and it is on GitHub. main has moved on. How do you bring reverb up to date?',
        options: ['git rebase main, then git push --force: a straight line is easier to read', 'git merge main into reverb, then git push', 'git rebase main, then git pull, then git push'], answer: 1,
        why: 'sol has the old commits. A merge adds to them, so sol just pulls. The rule: rebase what only you have, merge what others have too.',
        wrong: { 0: 'sol\'s copy still has the old commits, and your force push replaces the branch under them. If sol pushed something in the meantime, it is off the branch.',
          2: 'The pull fetches the old versions of your commits back and merges them with the new ones: every commit is in there twice.' } },
    },
    {
      say: `<p>Work is messy and that's fine; you can clean up before you show it. <code>git rebase -i main</code>
        (<code>-i</code> for interactive) gives you the list of your commits and lets you say what to do with each.
        The first word on a line decides:</p>
        <ul><li><code>pick</code> keep it</li>
        <li><code>reword</code> keep it, with a new message</li>
        <li><code>fixup</code> melt it into the commit above, and forget its message</li>
        <li><code>squash</code> melt it in, and keep both messages</li>
        <li><code>drop</code> throw it away</li></ul>
        <p>The oldest commit is at the top, and you can move the lines. Real git opens the list in your editor.
        Here, run the command once: it stops and prints the list. Write your version of that list on the lines
        under the command, and run it again.</p>`,
      task: `Leave two commits on <code>verse</code>: "add a verse" with the "oops" melted into it, and "add a bridge". The "asdf" commit goes.`,
      pre: ROUGH,
      code: `git rebase -i main\n# paste the list here and change it\n`,
      check: r => {
        const w = r.w;
        if (r.error && /editor/.test(r.error)) return 'That is the list. Copy its pick lines under the command (without a # in front), and change them.';
        if (not(r)) return not(r);
        const m = msgs(w, 'verse').slice(2), t = treeOf(w, w.branches.verse);
        if (t['scrap.txt'] != null) return 'scrap.txt is still there: the "asdf" line needs drop instead of pick.';
        if (!text(t, 'verse.txt').includes('twice')) return 'The correction to the verse got lost. fixup keeps the change and forgets the message; drop loses both.';
        if (m.length !== 2) return `verse has ${m.length} commits of its own (${m.join(', ')}). I'd like two.`;
        const v = Object.values(w.commits).find(c => c.id !== w.branches.verse && c.msg === m[0] && isAncestor(w, c.id, w.branches.verse));
        if (m.some(x => /oops/.test(x))) return 'The "oops" message is still in there: fixup leaves it out, squash keeps it.';
        return v && !text(v.tree, 'verse.txt').includes('twice') ? 'The oops went into the bridge. A fixup melts into the line above it: move it to just under "add a verse".' : true;
      },
      hints: ['Four lines, in this order: verse, oops, bridge, asdf.', 'The words, from top to bottom: <code>pick</code>, <code>fixup</code>, <code>pick</code>, <code>drop</code>.'],
      get solution() { return 'git rebase -i main\n' + ROUGH_LIST() + 'git log --oneline\n'; },
    },
    {
      say: `<p>A <b>conflict</b> is a question. git merges line by line: a line that only one side changed is easy.
        When both sides changed the same line (or lines right next to each other), it can't know what you want,
        so it stops and writes both into the file:</p>
        <pre>&lt;&lt;&lt;&lt;&lt;&lt;&lt; HEAD
a warm loop at 92 bpm
=======
a quiet loop at 70 bpm
&gt;&gt;&gt;&gt;&gt;&gt;&gt; dub</pre>
        <p>Above the line of equal signs is the branch you're on; below it is the one coming in. Choosing a side is
        often wrong. Ask what each of them <i>wanted</i>, and write a line that does both. Then
        <code>git add</code> says "this file is settled", and <code>git commit</code> finishes the merge.</p>
        <p>To give up and go back to before: <code>git merge --abort</code>.</p>`,
      task: `main made the loop warm. dub made it slow. Merge <code>dub</code> into main so the first line has both changes, and nothing else in the song is lost.`,
      pre: CLASH,
      code: `git merge dub || cat song.txt\n# your turn: write the whole song.txt, then add and commit\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, s = text(G.headTree(w)), f = w.files['song.txt'];
        if (w.unmerged.size || w.merging) return mark(f) ? 'The markers are still in song.txt. Write the file the way you want it, then git add song.txt and git commit.' : 'The file looks settled. Tell git: git add song.txt, then git commit -m "...".';
        if (mark(s)) return 'You committed the conflict markers themselves. They are ordinary text to git, so it let you. Write the real lines.';
        if (!msgs(w).includes('slower')) return 'dub isn\'t part of main yet: git merge dub, and settle the conflict instead of aborting.';
        const l = s.split('\n');
        if (!/warm/.test(l[0]) || !/70/.test(l[0])) return `The first line is "${l[0]}". One side wanted it warm, the other wanted 70 bpm: both can have what they want.`;
        return l.includes('kick on one, hat on the ands') && l.includes('end on a long chord') ? true : 'The first line is right, but one of the other lines got lost while you wrote the file.';
      },
      hints: ['Write the first line with <code>echo "a warm loop at 70 bpm" > song.txt</code>, and the other two after it with <code>>></code>.', 'Then <code>git add song.txt</code> and <code>git commit -m "merge dub: warm and slow"</code>.'],
      solution: `git merge dub || cat song.txt\necho "a warm loop at 70 bpm" > song.txt\necho "kick on one, hat on the ands" >> song.txt\necho "end on a long chord" >> song.txt\ngit add song.txt\ngit commit -m "merge dub: warm and slow"\ngit log --oneline --graph\n`,
    },
    {
      say: `<p>The same two branches again, but now you rebase <code>dub</code> onto main. git makes your commit again
        on top of main, meets the same conflict, and stops. Two things are different.</p>
        <p>The sides have swapped. During a rebase HEAD is <i>main</i>, since git is standing there and adding your
        commits one by one. So the part above the equal signs is main's, and the part below is your own. "Ours" and
        "theirs" swap along with it, which has cost many people their own work.</p>
        <p>And you finish with <code>git rebase --continue</code> in place of a commit.</p>`,
      task: `Read what somebody typed: they took "ours" to keep their own slow version. Run it, look at what they lost, and repair it so <code>dub</code> is warm and slow, on top of main.`,
      pre: CLASH_DUB,
      code: `git rebase main || cat song.txt
# "ours is mine, so keep ours"
git checkout --ours song.txt
git add song.txt
git rebase --continue
cat song.txt
git log --oneline
`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, t = treeOf(w, w.branches.dub), l = text(t).split('\n');
        if (w.rebasing) return 'The rebase is still waiting: git add song.txt, then git rebase --continue.';
        if (mark(text(t))) return 'The conflict markers ended up in the commit. Write the real lines before git add.';
        if (!msgs(w, 'dub').includes('warmer')) return 'dub isn\'t on top of main yet: git rebase main.';
        if (!/70/.test(l[0])) return `dub's first line is "${l[0]}": your 70 bpm is gone, and so is the commit "slower", since nothing was left of it. "Ours" was main's version. Write the line yourself instead.`;
        if (!/warm/.test(l[0])) return `The first line is "${l[0]}": now main's "warm" is lost. Write a line with both.`;
        if (l.length < 4) return 'The other two lines of the song are gone. Write all three.';
        return G.merges(w).length ? 'That is a merge. This one should end as a straight line, with git rebase main.' : true;
      },
      hints: ['Replace the <code>git checkout --ours</code> line with one <code>echo ></code> and two <code>echo >></code>.', 'If you are lost in the middle of a rebase: <code>git rebase --abort</code> puts everything back.'],
      solution: `git rebase main || cat song.txt\necho "a warm loop at 70 bpm" > song.txt\necho "kick on one, hat on the ands" >> song.txt\necho "end on a long chord" >> song.txt\ngit add song.txt\ngit rebase --continue\ncat song.txt\ngit log --oneline\n`,
    },
    {
      say: `<p>Sometimes you want one commit and not its neighbours. <code>git cherry-pick COMMIT</code> takes the
        change that commit made and makes it again on the branch you're on.</p>
        <p>The usual reason is a fix for a version people already use. <code>release-1</code> is out in the world.
        <code>main</code> has a fix they need, between two commits of a granular mode that isn't ready.</p>`,
      task: `Bring the fix to <code>release-1</code>, and nothing of the granular mode.`,
      pre: BACKPORT,
      code: `git log --oneline\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, t = treeOf(w, w.branches['release-1']);
        if (t['grains.txt'] != null) return 'The granular mode came along to release-1. A merge brings everything; cherry-pick brings one commit.';
        if (t['mix.txt'] == null) return treeOf(w, w.branches.main) && w.head === 'main' ? 'You\'re on main. Go to release-1 first: the change is made on the branch you\'re standing on.' : 'release-1 doesn\'t have the fix yet: git cherry-pick, and the number of "fix: don\'t clip at full volume".';
        return msgs(w).filter(m => m.startsWith('fix')).length === 1 ? true : 'main has the fix twice now. It only needed to go to release-1.';
      },
      hints: ['Switch first, then pick: <code>git switch release-1</code>.', 'The fix is the one before the newest on main: <code>main~1</code>.'],
      solution: `git log --oneline\ngit switch release-1\ngit cherry-pick main~1\ngit log --oneline\n`,
    },
    {
      quiz: { q: 'A branch has 30 commits: "wip", "fix", "fix again", a few good ones. You\'re about to show it to someone who has to read it. What is worth doing?',
        options: ['nothing: history should record what really happened', 'an interactive rebase into a few commits that each do one thing', 'squash all 30 into one, always'], answer: 1,
        why: 'The reader follows one step at a time, and later a revert or a cherry-pick can take one step out whole. Nobody but you had the commits yet, so nothing breaks.',
        wrong: { 0: 'True for a branch others already have. For a private one, "fix again" tells the reader nothing and makes every later search longer.',
          2: 'Good for a small change. For a big one it leaves a single commit too large to read, revert or search through.' } },
      say: `<p>One more use of the reflog: a rebase that went wrong is undone the same way as a reset. Find the line
        from before <code>rebase (start)</code> and go back to it.</p>`,
    },
  ],
  outro: `Rebase makes your commits again on a new base; interactive rebase lets you edit the list; a conflict asks what both sides wanted; cherry-pick carries one change across. All of them write new commits, so keep them for work that is still yours.`,
};

// ------------------------------------------------------------------ 4 aside

const HALF = SONG2 + `echo "# glimer" > README.md
git commit -am "a new readme"
git switch -c strings
echo "strings under the chord, not done" >> song.txt
echo "try: harmonics" > strings.txt
`;
const LISTEN = `#!/bin/bash\n# renders patch.txt and checks that it doesn't clip`;
const patch = lines => lines.map((l, k) => `echo "${l}" ${k ? '>>' : '>'} patch.txt`).join('\n') + '\n';
const HUNT = (() => {
  let s = `git init\ncat > listen.sh <<'EOF'\n${LISTEN}\nEOF\nchmod +x listen.sh\n` + patch(['osc sine 110', 'gain 0.3']) + `git add .\ngit commit -m "one voice"\ngit tag v1.0\n`;
  const steps = [['reverb hall', 'a hall'], ['osc sine 220', 'an octave up'], ['pan left 0.2', 'a little to the left'], ['osc tri 165', 'a fifth'], ['filter 1200', 'darker'], ['osc saw 55', 'something low'], ['delay 0.4', 'an echo'], ['reverb plate', 'a plate as well'], ['pan right 0.2', 'and to the right'], ['filter 900', 'darker still'], ['delay 0.8', 'a second echo']];
  for (const [l, m] of steps) s += `echo "${l}" >> patch.txt\ngit commit -am "${m}"\n`;
  return s;
})();

const aside = {
  id: 'aside', title: 'two things at once, and the bad commit', minutes: 17, bench: 'git',
  blurb: 'stash and worktrees for interruptions; bisect to find the commit that broke it',
  steps: [
    {
      say: `<p>You're in the middle of something and it doesn't work yet, and then something small and urgent comes
        in. <code>git stash</code> puts your unfinished changes on a shelf and gives you a clean folder.
        <code>git stash pop</code> takes them off the shelf again.</p>
        <ul><li><code>git stash push -m "strings"</code> puts a label on the pile. Do it: "WIP on strings" tells
        you nothing next month.</li>
        <li><code>-u</code> takes along <b>u</b>ntracked files as well. Without it, new files stay in your folder.</li>
        <li><code>git stash list</code> shows the shelf.</li></ul>`,
      task: `The readme on <code>main</code> says "glimer". Shelve your unfinished strings, <i>including the new file</i>, fix the name on main, and come back to <code>strings</code> with your work in the folder again.`,
      pre: HALF,
      code: `git status\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, m = treeOf(w, w.branches.main);
        if (!/glimmer/.test(text(m, 'README.md'))) return 'The readme on main still says "glimer": switch to main, write it again, commit.';
        if (text(m).includes('not done') || m['strings.txt'] != null) return 'Some of the unfinished strings got into the commit on main. Shelve everything first, new files too: git stash push -u.';
        if (w.head !== 'strings') return 'The fix is in. Now go back to the branch strings.';
        if (w.stash && w.stash.length) return 'Your work is still on the shelf: git stash pop.';
        return (w.files['song.txt'] || '').includes('not done') && w.files['strings.txt'] != null ? true : 'Part of your unfinished work is missing from the folder. Did the shelf get dropped instead of popped?';
      },
      hints: ['<code>git stash push -u -m "strings, half done"</code>, then <code>git switch main</code>.', 'Then <code>echo "# glimmer" > README.md</code>, commit, switch back, <code>git stash pop</code>.'],
      solution: `git status\ngit stash push -u -m "strings, half done"\ngit switch main\necho "# glimmer" > README.md\ngit commit -am "spell the name right"\ngit switch strings\ngit stash pop\n`,
    },
    {
      say: `<p>A shelf is fine for ten minutes. For a longer interruption there is a better way: a second folder.
        <code>git worktree add ../glimmer-fix main</code> makes one next to your project, with <code>main</code> in
        it. Both folders share one <code>.git</code>: the same commits, the same branches. Your unfinished work
        stays open where it was.</p>
        <p>You go there with <code>cd ../glimmer-fix</code>. A branch can be open in one worktree at a time. When
        you're done, <code>git worktree remove ../glimmer-fix</code> takes the folder away; the commits stay.</p>`,
      task: `The same fix, without touching your unfinished strings: make a worktree for <code>main</code>, fix the readme there and commit, come back, and remove the worktree.`,
      pre: HALF,
      code: `git worktree add ../glimmer-fix main\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, m = treeOf(w, w.branches.main);
        if (!/glimmer/.test(text(m, 'README.md'))) return 'main still says "glimer". cd ../glimmer-fix, write the readme, and commit there.';
        if (treeAt(w, '../glimmer-fix')) return 'Fixed. The second folder is still there: cd back to your project (cd ../glimmer), then git worktree remove ../glimmer-fix.';
        if (w.head !== 'strings') return 'You ended up on another branch in your own folder. With a worktree you never need to switch.';
        return (w.files['song.txt'] || '').includes('not done') && w.files['strings.txt'] != null ? true : 'Your unfinished work isn\'t in the folder any more. Leave it as it is, and do the fix only in ../glimmer-fix.';
      },
      hints: ['You\'re in a folder called <code>glimmer</code>, so <code>cd ../glimmer</code> brings you back.'],
      solution: `git worktree add ../glimmer-fix main\ncd ../glimmer-fix\necho "# glimmer" > README.md\ngit commit -am "spell the name right"\ncd ../glimmer\ngit worktree remove ../glimmer-fix\ngit log --oneline main\n`,
    },
    {
      quiz: { q: 'A build takes twenty minutes and fills the build folder. While it runs, you want to look something up in last year\'s version and maybe try a change there. What fits best?',
        options: ['git stash, git switch v1.0, look around, switch back, git stash pop', 'git worktree add ../glimmer-old v1.0', 'commit everything as "wip" and switch'], answer: 1,
        why: 'The other folder has its own files, so the running build never notices.',
        wrong: { 0: 'Switching changes the files under the running build, and afterwards everything has to be built again.',
          2: 'A "wip" commit is a good shelf, safer than a stash since it sits on your branch. But the switch still pulls the files away from under the build.' } },
      say: `<p>All three are fine tools. The question is what happens to the folder you're in.</p>`,
    },
    {
      say: `<p>The other half of this lesson is a search. It worked in <code>v1.0</code>, it's broken now, and there
        are eleven commits in between. Which one did it? You could try them all. Or try the middle one: if that is
        good, the bad one is in the second half. Every test halves what's left.</p>
        <p><code>git bisect</code> does the bookkeeping:</p>
        <ul><li><code>git bisect start</code>, then <code>git bisect bad</code> (this one is broken) and
        <code>git bisect good v1.0</code> (that one worked).</li>
        <li>git puts you on a commit in the middle. Test it, and say <code>good</code> or <code>bad</code>. Repeat
        until it names one.</li>
        <li><code>git bisect reset</code> takes you back to where you started.</li></ul>
        <p>Here the test is <code>./listen.sh</code>: it renders the patch and says whether it clips. A script ends
        with an <b>exit status</b>, 0 for "fine" and anything else for "wrong".</p>`,
      task: `Find the first commit that clips. Add a line, run, read, add the next. Leave the bisect open when git has named the commit.`,
      pre: HUNT,
      code: `./listen.sh || echo "broken now"\ngit bisect start\ngit bisect bad\ngit bisect good v1.0\n./listen.sh || echo "this one is bad"\n# your turn: git bisect good or bad, then ./listen.sh again\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, c = w.bisectFound && w.commits[w.bisectFound];
        if (!c) return w.bisect ? 'Not found yet. What did the last ./listen.sh say about this commit? Tell git: git bisect good, or git bisect bad.' : 'There is no search going on. Keep the four bisect lines at the top.';
        return c.msg === 'something low' ? true : `git named "${c.msg}", but that isn't the one. One of your answers was wrong: compare each with what ./listen.sh said just before it.`;
      },
      hints: ['If <code>./listen.sh</code> says CLIPS, the answer is <code>git bisect bad</code>.', 'Three or four answers are enough for eleven commits.'],
      get solution() {
        // answer the way the learner would, one test at a time
        let s = `./listen.sh || echo "broken now"\ngit bisect start\ngit bisect bad\ngit bisect good v1.0\n./listen.sh || echo "this one is bad"\n`;
        for (let k = 0; k < 6; k++) {
          const w = startWorld({ pre: HUNT + s });
          if (w.bisectFound) return s;
          s += PROGRAMS['listen.sh'](w).code ? 'git bisect bad\n' : 'git bisect good\n';
          if (!startWorld({ pre: HUNT + s }).bisectFound) s += './listen.sh || echo "this one is bad"\n';
        }
        return s;
      },
    },
    {
      say: `<p>If a script can answer, let it. <code>git bisect run ./listen.sh</code> runs the test on each commit and
        reads the exit status: 0 means good, 1 to 124 means bad, and 125 means "can't tell, skip this one" (say, a
        commit that doesn't build).</p>
        <p>You can give both ends at once: <code>git bisect start BAD GOOD</code>, the broken one first.</p>`,
      task: `Let git find it alone. Then <code>git bisect reset</code>, and undo the commit it found with a revert or by fixing the patch, so <code>./listen.sh</code> says "fine" on <code>main</code>. Commit it.`,
      pre: HUNT,
      code: `git bisect start HEAD v1.0\n# your turn\n./listen.sh\n`,
      check: r => {
        const w = r.w;
        if (w.bisect) return w.bisectFound ? `Found: "${w.commits[w.bisectFound].msg}". Now git bisect reset, to get back to main.` : (not(r) || 'The search has both ends but nobody is testing: git bisect run ./listen.sh.');
        if (not(r)) return not(r);
        if (!w.bisectFound) return 'Let git do the search first: git bisect run ./listen.sh.';
        const p = PROGRAMS['listen.sh']({ files: G.headTree(w) });
        if (p.code) return `On main, listen.sh still says: ${p.out}. Undo the change of "something low", or turn the gain down.`;
        if (!text(G.headTree(w), 'patch.txt').includes('delay 0.8')) return 'The patch doesn\'t clip any more, but newer work is missing from it. Undo one commit and keep the rest.';
        return msgs(w).includes('something low') ? true : 'The bad commit is gone from the history. It works, but here I\'d like it undone with a new commit.';
      },
      hints: ['The revert may stop with a conflict, since later commits added lines right next to it. Then it\'s simpler to repair the patch.', 'Four voices at 0.3 make 1.2. With <code>echo "gain 0.8" >> patch.txt</code> on top it is 0.96.'],
      solution: `git bisect start HEAD v1.0\ngit bisect run ./listen.sh\ngit bisect reset\necho "gain 0.8" >> patch.txt\ngit commit -am "turn it down: four voices were too loud"\n./listen.sh\n`,
    },
    {
      quiz: { q: 'There are 1000 commits between good and bad. Roughly how many tests does bisect need, and what does it need from your history?',
        options: ['about 10 tests; and commits that each build and run', 'about 500 tests; any history will do', 'about 10 tests; any history will do'], answer: 0,
        why: 'Halving 1000 ten times leaves one. But it only helps if the commit in the middle can be tested, and if the commit it names is small enough to read.',
        wrong: { 1: 'That is what you\'d need on average going one by one. Halving is much faster: 1000, 500, 250, and so on, ten steps.',
          2: 'Ten is right. But if half the commits don\'t build, there is little to test, and the answer "somewhere in these twenty" helps less.' } },
      say: `<p>This is one more reason for small commits that each work.</p>`,
    },
  ],
  outro: `Stash for minutes, a worktree for hours, and bisect for "it used to work". If you can write the test as a script, the search costs you two lines.`,
};

// ------------------------------------------------------------------ 5 together

const guard = (over = {}) => w => {
  const repo = G.repo(w);
  repo.protected = { main: { approvals: 0, checks: false, ...over } };
};
const TESTED = tree => [{ name: 'test', ok: !!tree['song.txt'] && !mark(tree['song.txt']), says: 'song.txt is missing or has conflict markers' }];
const reviewed = w => {
  guard({ approvals: 1, checks: true })(w);
  const repo = G.repo(w);
  repo.ci = tree => TESTED(tree);
  repo.reviewerName = 'sol';
  repo.reviewer = ({ tree }) => {
    const n = +(/feedback\s+([\d.]+)/.exec(tree['delay.txt'] || '') || [])[1];
    return n >= 1 ? { ok: false, body: `feedback ${n} means every echo is louder than the last one, so it never stops. Something under 1, please.` } : { ok: true, body: 'sounds good, thank you' };
  };
};
const DELAY = ONLINE2 + `git switch -c delay
echo "time 0.4" > delay.txt
echo "feedback 1.2" >> delay.txt
git add delay.txt
git commit -m "a delay"
git push -u origin delay
gh pr create --title "A delay" --body "An echo after every note. Try it with the bell."
`;
const ON_MAIN = ONLINE2 + `echo "bell on bar four" >> song.txt
git commit -am "a bell"
`;
const THEIRS = w => theirRepo(w, 'sol/drizzle', [
  ['first drops', { 'README.md': '# drizzle\nrain for the headphones\n', 'drops.txt': 'soft\nsofter\n' }],
  ['wind', { 'wind.txt': 'from the left\n' }],
]);

const NEXT_START = `// "1.4.2" and the messages since then -> the next version, as text
function nextVersion(version, messages) {
  const [major, minor, patch] = version.split('.').map(Number)

  // your turn

  return version
}
`;
const NEXT = `function nextVersion(version, messages) {
  const [major, minor, patch] = version.split('.').map(Number)
  let level = 0
  for (const m of messages) {
    const [, type, bang] = /^(\\w+)(?:\\([^)]*\\))?(!)?:/.exec(m) || []
    if (bang || /^BREAKING CHANGE: /m.test(m)) level = 3
    else if (type === 'feat') level = Math.max(level, 2)
    else if (type === 'fix') level = Math.max(level, 1)
  }
  if (level === 3) return \`\${major + 1}.0.0\`
  if (level === 2) return \`\${major}.\${minor + 1}.0\`
  if (level === 1) return \`\${major}.\${minor}.\${patch + 1}\`
  return version
}
`;
const NEXT_CASES = [
  [['1.4.2', ['fix: no click at the loop point']], '1.4.3'],
  [['1.4.2', ['feat: a bell', 'fix: no click']], '1.5.0'],
  [['1.4.2', ['fix: no click', 'feat: a bell']], '1.5.0'],
  [['1.4.2', ['fix(delay): feedback under 1']], '1.4.4'.replace('4.4', '4.3')],
  [['1.4.2', ['feat!: patches are saved in a new format', 'fix: a typo']], '2.0.0'],
  [['1.4.2', ['feat(files)!: a new format']], '2.0.0'],
  [['1.4.2', ['fix: rename the knob\n\nBREAKING CHANGE: old presets need a new name']], '2.0.0'],
  [['1.4.2', ['docs: how to play it', 'chore: tidy']], '1.4.2'],
  [['1.4.2', ['docs: a feat: is a new thing']], '1.4.2'],
  [['0.9.9', []], '0.9.9'],
];

const together = {
  id: 'together', title: 'working with other people', minutes: 22, bench: 'git',
  blurb: 'pull requests, review, protected branches, squash or merge or rebase, commit messages, forks',
  steps: [
    {
      say: `<p>With more than one person, <code>main</code> becomes the version everyone trusts. So nobody works on it
        directly. You work on a <b>feature branch</b>, push it, and ask: "please take this in". On GitHub that
        question is a <b>pull request</b>, or PR: a page with your commits, the changes, the tests, and room to
        talk about them.</p>
        <p><code>git push -u origin bell</code> sends the branch. <code>gh pr create</code> opens the request, with
        <code>--title</code> and <code>--body</code>. The body is for the person who reads it: what changes, why,
        and how to try it.</p>`,
      task: `Make a branch <code>bell</code>, add a line about a bell to <code>song.txt</code>, commit, push the branch and open a pull request. Leave <code>main</code> alone.`,
      pre: ONLINE2, setup: guard(),
      code: `git switch -c bell\n# your turn\ngh pr list\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, repo = G.repo(w), pr = (repo.prs || [])[0];
        if (msgs(w).length > 2) return 'The bell is on main here. Commit it on the branch bell.';
        if (!w.branches.bell || msgs(w, 'bell').length < 3) return 'There is nothing new on the branch bell yet: change song.txt and commit.';
        if (!repo.branches.bell) return 'GitHub doesn\'t have your branch yet: git push -u origin bell.';
        if (!pr) return 'The branch is on GitHub. Now ask: gh pr create --title "..." --body "...".';
        return (pr.body || '').trim() ? true : 'Your pull request has no text. Say in --body what changes and why, for the person who has to read it.';
      },
      hints: ['<code>gh pr create --title "A bell" --body "One soft bell on bar four."</code>'],
      solution: `git switch -c bell\necho "bell on bar four" >> song.txt\ngit commit -am "a bell on bar four"\ngit push -u origin bell\ngh pr create --title "A bell on bar four" --body "The loop needed something to wait for. One soft bell."\ngh pr list\n`,
    },
    {
      say: `<p>To make sure nobody pushes to <code>main</code> by accident, you included, you can switch on rules for it:
        a <b>protected branch</b>. The usual rules: changes come in through a pull request, the tests have to pass,
        somebody else has to approve. On GitHub it's under the repository's settings (rulesets, or branch
        protection rules).</p>
        <p>You forgot, and committed the bell on <code>main</code>. The push will be refused.</p>`,
      task: `Read the refusal. Then move the commit to a branch called <code>bell</code>, put your own <code>main</code> back to what GitHub has, and send the bell as a pull request.`,
      pre: ON_MAIN, setup: guard(),
      code: `git push || echo "refused: read the lines above"\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, repo = G.repo(w);
        if (!w.branches.bell) return 'Give the commit a branch of its own first, while you\'re standing on it: git branch bell.';
        if (!msgs(w, 'bell').includes('a bell')) return 'The branch bell doesn\'t have the commit "a bell". Make the branch before you move main back. (git reflog, if it\'s gone.)';
        if (w.branches.main !== repo.branches.main) return 'Your main still has a commit that GitHub\'s doesn\'t. While you\'re on main: git reset --hard origin/main.';
        if (!repo.branches.bell) return 'Now send the branch: git switch bell, git push -u origin bell.';
        return (repo.prs || []).length ? true : 'And open the pull request: gh pr create --title "..." --body "...".';
      },
      hints: ['<code>git branch bell</code> puts a second name on the commit. Then main can let go of it.', '<code>origin/main</code> is where GitHub\'s main was when you last asked.'],
      solution: `git push || echo "refused: read the lines above"\ngit branch bell\ngit reset --hard origin/main\ngit switch bell\ngit push -u origin bell\ngh pr create --title "A bell" --body "On bar four, softly."\n`,
    },
    {
      say: `<p>Somebody reads your pull request: a <b>review</b>. They can approve it, or ask for changes. That isn't a
        mark for you, it's about the change. Reviewing goes both ways, and a few habits help: say what you saw and
        why it matters, ask where you're not sure, and keep taste apart from faults.</p>
        <p>To answer, you just commit on the same branch and push. The pull request follows along, and the tests run
        again. <code>gh pr view 1 --comments</code> shows what was said, <code>gh pr checks 1</code> the tests, and
        <code>gh pr merge 1</code> takes it in. (Without a number, <code>gh</code> takes the pull request of the
        branch you're on.)</p>
        <p><code>--squash</code> makes one commit out of the whole branch as it goes into main.</p>`,
      task: `sol has read your delay. Find out what's wrong, repair it, push, and merge the pull request with <code>--squash</code>.`,
      pre: DELAY, setup: reviewed,
      code: `gh pr view 1 --comments\ngh pr checks 1\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, pr = (G.repo(w).prs || [])[0], n = +(/feedback\s+([\d.]+)/.exec(text(treeOf(w, w.branches.delay || remote(r)), 'delay.txt')) || [])[1];
        if (!pr) return 'The pull request is gone. Start again from the first two lines.';
        if (pr.state !== 'MERGED' && !(n < 1)) return `delay.txt says feedback ${n}. sol explained what that does: write delay.txt again with less than 1.`;
        if (pr.state !== 'MERGED') return 'Repaired here. Commit it, push it, and then gh pr merge 1 --squash.';
        const t = treeOf(w, remote(r));
        if (!text(t, 'delay.txt').includes('time')) return 'The time line is missing from delay.txt on main now. Write both lines.';
        return G.merges(w).length ? 'It\'s in, but with a merge commit. This time: --squash.' : true;
      },
      hints: ['Write both lines: <code>echo "time 0.4" > delay.txt</code> and <code>echo "feedback 0.6" >> delay.txt</code>.', 'Then <code>git commit -am "..."</code>, <code>git push</code>, <code>gh pr merge 1 --squash</code>.'],
      solution: `gh pr view 1 --comments\ngh pr checks 1\necho "time 0.4" > delay.txt\necho "feedback 0.6" >> delay.txt\ngit commit -am "feedback under 1, so the echo dies away"\ngit push\ngh pr merge 1 --squash\n`,
    },
    {
      say: `<p>GitHub offers three buttons, and each leaves another history on main:</p>
        <ul><li><b>merge</b>: all your commits, plus one that joins them. The branch stays visible as a branch.</li>
        <li><b>squash</b>: one new commit with everything in it. The steps are gone from main.</li>
        <li><b>rebase</b>: all your commits made again on top of main, no joining commit.</li></ul>
        <p>After a squash or a rebase, git on your own computer doesn't recognise your branch as merged, since main has
        other commits than yours. <code>git branch -d</code> refuses, and you need <code>-D</code>.</p>`,
      quiz: { q: 'A pull request has four commits that each do one thing and each pass the tests: move the file reader, add the new format, convert old patches, remove the old code. Which way in?',
        options: ['squash: one line on main per pull request, always', 'merge or rebase: keep the four', 'it makes no difference, the files end up the same'], answer: 1,
        why: 'Later you may want to revert only "remove the old code", or have a bisect name one of the four. Squash is for the other kind: "wip", "fix", "fix again".',
        wrong: { 0: 'A fine habit for small or messy branches. Here it glues four good steps into one that nobody can take apart again.',
          2: 'The files are the same today. The difference shows when you search the history or undo a part of it.' } },
    },
    {
      say: `<p>If messages follow a pattern, a program can read them. A common one is
        <b>conventional commits</b>: a type, maybe a part in brackets, a colon, and what it does.</p>
        <pre>feat: a bell on bar four
fix(delay): feedback stays under 1
feat!: patches are saved in a new format</pre>
        <p><code>feat</code> is something new, <code>fix</code> a repair. Others, like <code>docs</code>,
        <code>test</code> or <code>chore</code>, change nothing for the people who use it. A <code>!</code> before the
        colon, or a line further down that starts with <code>BREAKING CHANGE: </code>, says that something old stops
        working.</p>
        <p>From that you can work out the next version number, major.minor.patch: a breaking change raises the first
        and sets the others to 0, a feat raises the second and sets the last to 0, a fix raises the last.</p>`,
      task: `Write <code>nextVersion</code>. The biggest change among the messages decides. If there's nothing for users, the version stays.`,
      bench: 'js', lang: 'js', exports: ['nextVersion'],
      show: fns => NEXT_CASES.slice(0, 8).map(([a, want]) => { let got; try { got = fns.nextVersion && fns.nextVersion(...a); } catch (e) { got = 'error: ' + e.message; } return { in: a[1].map(m => m.split('\n').join(' / ')).join('  +  ') || '(nothing)', from: a[0], got, want }; }),
      code: NEXT_START,
      check: r => {
        if (r.error) return `Line ${r.line || '?'}: ${r.error}`;
        const f = r.fns.nextVersion;
        if (typeof f !== 'function') return 'I can\'t find a function called nextVersion.';
        for (const [a, want] of NEXT_CASES) {
          let got; try { got = f(...a); } catch (e) { return `nextVersion broke on ${JSON.stringify(a[1])}: ${e.message}`; }
          if (got !== want) return `From ${a[0]} with ${JSON.stringify(a[1])} you get ${JSON.stringify(got)}; it should be "${want}".`;
        }
        return true;
      },
      hints: ['Go through the messages and remember the highest level so far: 0 nothing, 1 fix, 2 feat, 3 breaking.', 'This pattern takes the type and the exclamation mark apart: <code>/^(\\w+)(?:\\([^)]*\\))?(!)?:/</code>', 'For the other sign: <code>/^BREAKING CHANGE: /m.test(message)</code>. The <code>m</code> lets <code>^</code> match at the start of every line.'],
      solution: NEXT,
    },
    {
      say: `<p>You can't push to somebody else's repository, and you don't need to. A <b>fork</b> is your own copy of it on
        GitHub. You push a branch to your fork and open the pull request from there to theirs.</p>
        <p><code>gh repo fork sol/drizzle --clone</code> makes the fork, downloads it, and sets two remotes:
        <code>origin</code> is your fork, <code>upstream</code> is the original. When the original moves on, you
        <code>git fetch upstream</code> and merge or rebase onto <code>upstream/main</code>.</p>`,
      task: `<code>drizzle</code> has rain and wind but no thunder. Fork it, add a file <code>thunder.txt</code> on a branch of its own, and offer it to sol with a pull request.`,
      setup: THEIRS,
      code: `gh repo fork sol/drizzle --clone\ncd drizzle\ngit remote -v\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, up = G.repo(w, 'sol/drizzle'), mine = G.repo(w, 'you/drizzle');
        if (!mine) return 'There is no fork yet: gh repo fork sol/drizzle --clone.';
        const b = Object.keys(mine.branches).find(n => n !== 'main' && treeOf(w, mine.branches[n])['thunder.txt'] != null);
        if (!b) return treeOf(w, mine.branches.main)['thunder.txt'] != null ? 'The thunder is on your fork\'s main. Keep main equal to sol\'s, and use a branch: next time you want to offer two things at once.' : 'Your fork has no branch with thunder.txt on it yet: git switch -c thunder, commit, git push -u origin thunder.';
        const pr = (up.prs || [])[0];
        return pr ? true : 'The branch is on your fork. Now offer it: gh pr create --title "..." --body "...". It goes to the original by itself.';
      },
      hints: ['After <code>gh repo fork</code> it\'s the same as before: branch, file, <code>git add</code>, commit, push, <code>gh pr create</code>.'],
      solution: `gh repo fork sol/drizzle --clone\ncd drizzle\ngit remote -v\ngit switch -c thunder\necho "far away" > thunder.txt\ngit add thunder.txt\ngit commit -m "feat: thunder, far away"\ngit push -u origin thunder\ngh pr create --title "Thunder, far away" --body "One low rumble every few minutes. It is off until you ask for it."\n`,
    },
    {
      say: `<p>The last question is how long branches live. Two habits:</p>
        <ul><li><b>Trunk-based</b>: everyone merges small pieces into <code>main</code> every day or so. Unfinished
        things are in there but switched off. Releases are tags on main.</li>
        <li><b>Release branches</b>: <code>release-1</code> lives on beside main and only gets fixes, picked over one
        by one, for people who can't move to version 2 yet.</li></ul>
        <p>You can combine them: work on the trunk, and make a release branch only when an old version needs a fix.</p>`,
      quiz: { q: 'You make a plug-in alone, with a friend who sends a pull request now and then. Everybody can update for free. Which habit fits?',
        options: ['main, short branches, tags; a release branch only if an old version ever needs a fix', 'main, develop, release and hotfix branches from the start, to be ready', 'one long branch per feature, merged when it\'s perfect'], answer: 0,
        why: 'Every long-lived branch has to be kept in step with the others. Pay for that when you need it.',
        wrong: { 1: 'That scheme was made for software with several supported versions and a planned release day. For you it means merging everything twice.',
          2: 'The longer a branch lives, the more it conflicts, and "perfect" keeps moving. Small pieces that work are easier to take in.' } },
    },
  ],
  outro: `Branch, push, pull request, review, merge. Protected branches keep the habit alive on a tired evening, and a fork lets you do the same with a project that isn't yours.`,
};

// ------------------------------------------------------------------ 6 guards

const HOOKED = SONG2 + `cat > .git/hooks/pre-commit <<'EOF'
#!/bin/sh
# don't commit notes to myself
if git diff --cached | grep -q "^+.*FIXME"; then
  echo "there is a FIXME in what you're about to commit"
fi
EOF
echo "verse: FIXME ask sol about the words" >> song.txt
`;
const CRLF = ONLINE2 + `printf '#!/bin/bash\\r\\necho packing\\r\\ntar -czf dist/Glimmer-Linux.tar.gz build\\r\\n' > package.sh
chmod +x package.sh
git add package.sh
git commit -m "a packaging script, written on Windows"
`;
const BIG = ONLINE2 + `echo "RIFF (120 MB of audio)" > take7.wav
git add take7.wav
git commit -m "the long take"
echo "mixed from take 7" >> song.txt
git commit -am "a new mix"
git rm take7.wav
git commit -m "remove the take, too big"
`;
const LEAK = ONLINE2 + `echo "UPLOAD_KEY=not-a-real-key-7f3a" > .env
git add .
git commit -m "upload to the server"
echo "upload after every render" >> README.md
git commit -am "say how it uploads"
git rm --cached .env
echo ".env" > .gitignore
git add .gitignore
git commit -m "stop tracking .env"
git push
`;
const MONO = `git init
echo "one loop" > looper/main.txt
echo "one drone" > drone/main.txt
echo "shared knobs" > kit/knobs.txt
git add .
git commit -m "looper, drone, and a shared kit"
git tag looper-v1.0.0
git tag drone-v2.1.0
echo "two loops" > looper/main.txt
git commit -am "looper: two loops"
echo "a lower drone" > drone/main.txt
git commit -am "drone: lower"
git tag drone-v2.1.1
echo "undo, one step" >> looper/main.txt
git commit -am "looper: undo"
gh repo create glimmer --public
git remote add origin https://github.com/you/glimmer.git
git push -u origin main
git push --tags
`;
const everIn = (w, from, path) => [...G.ancestors(w, from)].some(id => w.commits[id].tree[path] != null);

const guards = {
  id: 'guards', title: 'hooks, big files, leaked keys, many apps', minutes: 20, bench: 'git',
  blurb: 'what goes wrong in a repository that is used for real, and what keeps it out',
  steps: [
    {
      say: `<p>A <b>hook</b> is a script git runs at a certain moment. <code>.git/hooks/pre-commit</code> runs before every
        commit; if it ends with an exit status other than 0, the commit doesn't happen. A script ends with
        <code>exit 1</code> to say no. If it just stops at the end, the status is that of its last command.</p>
        <p>This hook should refuse a commit that has a FIXME in it. It doesn't. There are two faults, and git tells
        you about one of them.</p>`,
      task: `Repair the hook, so the first commit is refused. Then take the FIXME out of the song and commit for real.`,
      pre: HOOKED,
      code: `cat > .git/hooks/pre-commit <<'EOF'
#!/bin/sh
# don't commit notes to myself
if git diff --cached | grep -q "^+.*FIXME"; then
  echo "there is a FIXME in what you're about to commit"
fi
EOF
git commit -am "a verse" || echo "refused, good"
# your turn: without the FIXME, commit again
`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, runs = w.hookRuns || [];
        if (Object.values(w.commits).some(c => /FIXME/.test(c.tree['song.txt'] || ''))) return runs.length ? 'The hook ran and complained, and the FIXME went in all the same: it never said no. The last thing in the if must be exit 1.' : 'The FIXME went in and the hook never ran. Read the hint in the output: git only runs a hook you are allowed to run (chmod +x).';
        if (!runs.some(x => x.code !== 0)) return 'The hook hasn\'t refused anything yet. Keep the first commit, the one with the FIXME, so you can see it work.';
        if (msgs(w).length < 3) return 'It refuses, good. Now write the verse without the FIXME, and commit.';
        return /verse/.test(text(G.headTree(w))) ? true : 'The commit is in, but the verse is gone from the song.';
      },
      hints: ['<code>chmod +x .git/hooks/pre-commit</code> makes it a program.', 'And <code>exit 1</code>, after the echo and before <code>fi</code>.', '<code>git restore song.txt</code> takes the bad line out. Since -a added it, use <code>git restore --staged</code> first if git says it is staged.'],
      solution: `cat > .git/hooks/pre-commit <<'EOF'
#!/bin/sh
# don't commit notes to myself
if git diff --cached | grep -q "^+.*FIXME"; then
  echo "there is a FIXME in what you're about to commit"
  exit 1
fi
EOF
chmod +x .git/hooks/pre-commit
git commit -am "a verse" || echo "refused, good"
git restore song.txt
echo "verse: only the bell" >> song.txt
git commit -am "a verse"
`,
    },
    {
      quiz: { q: 'A team wants every commit on main to pass the tests. Where does that rule belong?',
        options: ['in a pre-commit hook: it runs before anything is committed', 'in the tests on GitHub, required by a protected main; hooks are a help for yourself', 'in the readme, in bold'], answer: 1,
        why: 'Hooks live in .git, so they aren\'t copied when somebody clones, and git commit --no-verify skips them. The server is the place nobody can walk around.',
        wrong: { 0: 'It only runs on computers where somebody installed it, and --no-verify steps past it. And if the tests take a minute, everyone will.',
          2: 'People do forget, and then main is broken for everyone.' } },
      say: `<p>To share hooks you can keep them in a normal folder and have everyone run
        <code>git config core.hooksPath hooks</code> once. They stay a courtesy.</p>`,
    },
    {
      say: `<p>Text files end their lines in one of two ways. macOS and Linux write one character, LF. Windows writes two,
        CR and LF. You don't see it, but bash does: it reads the CR as part of the command.</p>
        <p><code>.gitattributes</code> settles it for the whole project, one pattern a line:</p>
        <ul><li><code>* text=auto</code>: git keeps LF in the repository for everything it recognises as text.</li>
        <li><code>*.sh text eol=lf</code>: these get LF in everyone's folder, on Windows too.</li>
        <li><code>*.wav binary</code>: hands off, never touch a byte.</li></ul>
        <p>Files that went in wrong are put right with <code>git add --renormalize .</code>, and
        <code>git ls-files --eol</code> shows what each file has.</p>`,
      task: `<code>package.sh</code> was written on Windows and breaks. Add a <code>.gitattributes</code> so scripts always get LF, put the script right, and commit both. Your folder should get the repaired version too.`,
      pre: CRLF,
      code: `./package.sh || git ls-files --eol\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, h = G.headTree(w), a = h['.gitattributes'];
        if (!a) return 'There is no .gitattributes in the last commit yet.';
        if (/\r/.test(h['package.sh'] || '')) return 'The rule is there, but the repository still holds the old line endings: git add --renormalize . and commit.';
        if (!/eol=lf/.test(a)) return 'The script is right now, but nothing keeps it that way: on Windows it may get CR LF again. *.sh text eol=lf.';
        return /\r/.test(w.files['package.sh'] || '') ? 'Right in the repository, but the file in your folder is still the old one. rm package.sh, then git restore package.sh writes it fresh.' : true;
      },
      hints: ['<code>echo "*.sh text eol=lf" > .gitattributes</code>', 'After the commit: <code>rm package.sh</code> and <code>git restore package.sh</code>, then try it.'],
      solution: `./package.sh || git ls-files --eol\necho "* text=auto" > .gitattributes\necho "*.sh text eol=lf" >> .gitattributes\ngit add --renormalize .\ngit add .gitattributes\ngit commit -m "LF line endings for scripts, everywhere"\nrm package.sh\ngit restore package.sh\n./package.sh\n`,
    },
    {
      say: `<p>git keeps every version of everything, so a big file stays in there for ever, and everyone who clones
        downloads it. GitHub refuses any file over 100 MB. Renders, takes and installers belong on a release or on a
        disk; if a big file must follow the versions, there is an add-on, <b>Git LFS</b>, which keeps a small note
        in git and the file elsewhere (with its own limits on space and traffic).</p>
        <p>Somebody committed a 120 MB take, noticed, and deleted it in a later commit. The push is still refused.</p>`,
      task: `Read why. None of these three commits has been pushed, so you may rewrite them: end with <code>song.txt</code> saying "mixed from take 7", no trace of the take in the history, <code>*.wav</code> ignored, and everything pushed.`,
      pre: BIG,
      code: `git push || git log --oneline --stat\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w;
        if (everIn(w, w.branches.main, 'take7.wav')) return 'take7.wav is gone from the last commit, but an older one still has it, and a push sends them all. Go back to origin/main with a reset that keeps your folder.';
        if (!text(G.headTree(w)).includes('take 7')) return 'The new mix is gone from song.txt. git reset (without --hard) keeps your files as they are.';
        if (!/\*\.wav|take7\.wav/.test(G.headTree(w)['.gitignore'] || '')) return 'The history is clean. Put *.wav in .gitignore and commit that too, so it won\'t happen again.';
        return remote(r) === w.branches.main ? true : 'All good here. Now git push.';
      },
      hints: ['<code>git reset --soft origin/main</code> puts all three commits back into one pile. The take was removed again in the last one, so it isn\'t in the pile.', 'If you\'re already past that: <code>git restore --staged take7.wav</code>.'],
      solution: `git push || git log --oneline --stat\ngit reset --soft origin/main\necho "*.wav" > .gitignore\ngit add .gitignore\ngit commit -m "a new mix, and no audio in git"\ngit push\n`,
    },
    {
      say: `<p>Worse than a big file is a secret: a password, or a key that lets a program into a server. Deleting it in the
        next commit doesn't help. Anyone with the repository can read the old commit, and on a public one, programs
        that search for keys find it within minutes.</p>
        <p>Here a file <code>.env</code> with a key (a made-up one) was pushed two commits ago.
        <code>git log --oneline -- .env</code> lists the commits that touched it.</p>`,
      pre: LEAK,
      code: `git status\ngit log --oneline -- .env\ngit show HEAD~2:.env\n`,
      quiz: { q: 'Run it: the key is still readable. What do you do first?',
        options: ['rewrite the history so the key is gone, then force push', 'make the repository private', 'switch the key off where it was issued, and make a new one'], answer: 2,
        why: 'Once it was out, it is out: copies, forks and caches don\'t follow your force push. A key that no longer opens anything can be read by anyone.',
        wrong: { 0: 'Worth doing afterwards. But while you\'re doing it the key still works, for whoever copied it already.',
          1: 'That stops new readers. It does nothing about the ones who have it.' } },
    },
    {
      say: `<p>The key is switched off now. Cleaning the history is the second step, and it isn't always worth it, since every
        commit after the leak gets a new number and everyone has to clone again. For a file you do want gone there is
        <code>git filter-repo</code> (an extra tool, not part of git):</p>
        <pre>git filter-repo --invert-paths --path .env --force</pre>
        <p><code>--path</code> chooses files to keep, and <code>--invert-paths</code> turns that round: keep
        everything else. As a precaution it removes the remote <code>origin</code>, so you add it again and push
        with <code>--force</code>. It wants a fresh clone; <code>--force</code> on the first line says you know what
        you're doing.</p>`,
      task: `Take <code>.env</code> out of every commit, connect GitHub again, and replace what is there.`,
      pre: LEAK,
      code: `git log --oneline -- .env\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w;
        if (everIn(w, w.branches.main, '.env')) return 'Some commit in your main still has .env: git filter-repo --invert-paths --path .env --force.';
        if (msgs(w).length < 4 || !text(G.headTree(w), 'README.md').includes('upload after')) return 'More than the key is gone: the other commits should stay. --invert-paths means "everything except this path".';
        if (!w.remotes || !w.remotes.origin) return 'Clean here. filter-repo removed origin: git remote add origin https://github.com/you/glimmer.git.';
        return remote(r) && !everIn(w, remote(r), '.env') ? true : 'GitHub still has the old history, with the key in it. It will refuse a normal push: git push --force origin main.';
      },
      hints: ['Three lines: filter-repo, <code>git remote add origin ...</code>, <code>git push --force origin main</code>.'],
      solution: `git log --oneline -- .env\ngit filter-repo --invert-paths --path .env --force\ngit remote add origin https://github.com/you/glimmer.git\ngit push --force origin main\ngit log --oneline -- .env\n`,
    },
    {
      say: `<p>Last, a repository with several apps in it: a <b>monorepo</b>. This one has a looper, a drone, and a kit of
        knobs both use. A change to the kit and to both apps is one commit, which is the point of it. But the apps
        are released on their own days, so a tag like <code>v1.2.0</code> says too little. The tag gets the app's
        name in front: <code>looper-v1.0.0</code>.</p>
        <p>Then every question gets a path or a pattern:</p>
        <ul><li><code>git tag --list "looper-v*"</code>: this app's versions.</li>
        <li><code>git log --oneline looper-v1.0.0..HEAD -- looper</code>: what changed in this folder since that tag.
        <code>A..B</code> means "in B but not in A".</li></ul>`,
      task: `Print what changed in <code>looper</code> since its last release. It's something new and nothing breaks, so tag the right next version of the looper and push that tag. Leave the drone alone.`,
      pre: MONO,
      code: `git tag\n# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, repo = G.repo(w), fresh = Object.keys(w.tags).filter(t => !['looper-v1.0.0', 'drone-v2.1.0', 'drone-v2.1.1'].includes(t));
        const o = String(r.output).split('\n').filter(l => /^[0-9a-f]{7} /.test(l));
        if (!o.some(l => l.includes('looper: undo'))) return 'Look first: git log --oneline looper-v1.0.0..HEAD -- looper.';
        if (o.some(l => l.includes('drone: lower'))) return 'Your list has a change of the drone in it. Put -- looper at the end, and only that folder counts.';
        if (!fresh.length) return 'Now the tag. New things and nothing broken raises the middle number.';
        if (fresh.length > 1 || fresh[0] !== 'looper-v1.1.0') return `You made ${fresh.join(', ')}. The looper was at 1.0.0 and got something new: looper-v1.1.0.`;
        return repo.tags['looper-v1.1.0'] ? true : 'The tag is only here. Send that one: git push origin looper-v1.1.0.';
      },
      hints: ['<code>git tag looper-v1.1.0</code>, then <code>git push origin looper-v1.1.0</code>.'],
      solution: `git tag\ngit log --oneline looper-v1.0.0..HEAD -- looper\ngit tag looper-v1.1.0\ngit push origin looper-v1.1.0\n`,
    },
    {
      quiz: { q: 'You have three small apps that share a set of knobs. When is one repository the wrong choice?',
        options: ['when the apps are released on different days', 'when one of them has to stay private, or belongs to other people', 'when they use different languages'], answer: 1,
        why: 'Who may read and write is set for the whole repository. That is the wall you can\'t put inside it.',
        wrong: { 0: 'Per-app tags take care of that.', 2: 'git doesn\'t mind. Each folder can have its own way of building.' } },
      say: `<p>The price of one repository: every clone brings everything, and the build has to work out which app a change
        touches. You'll do that in the next chapter, with path filters.</p>`,
    },
  ],
  outro: `Hooks for yourself, rules on the server for everyone. Line endings in .gitattributes, big files elsewhere, keys never in git, and if one gets in, switch it off before anything else. With this you can keep a repository healthy for years.`,
};

export const FURTHER_GIT = [objects, undo, tidy, aside, together, guards];
export { ROUGH, CLASH, HUNT, LEAK, MONO, NEXT_CASES };
