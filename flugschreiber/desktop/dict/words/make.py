# the English thesaurus (WordNet, in the MyThes form LibreOffice uses) cut down to what the app shows:
#   word<TAB>kinds, most senses first (n v a r), and how many senses<TAB>up to 16 words of like meaning
import gzip, re, sys
src, out = sys.argv[1], sys.argv[2]
kind = {'noun': 'n', 'verb': 'v', 'adj': 'a', 'adv': 'r'}
ok = re.compile(r"^[a-z][a-z'-]*$"); like = re.compile(r"^[a-z][a-z' -]*$")
rows = []
with open(src, encoding='utf-8') as f:
    next(f)
    while True:
        head = f.readline()
        if not head: break
        word, n = head.rstrip('\n').rsplit('|', 1)
        near, far, count = [], [], {}
        for _ in range(int(n)):
            p = f.readline().rstrip('\n').split('|')
            k = kind.get(p[0].strip('()'), '')
            if k: count[k] = count.get(k, 0) + 1
            a, b = [], []
            for s in p[1:]:
                m = re.match(r'^(.*?) \((.*)\)$', s)
                t, note = (m.group(1), m.group(2)) if m else (s, '')
                if t == word or not like.match(t) or 'antonym' in note: continue
                (b if note else a).append(t)
            near.append(a); far.append(b)
        if not ok.match(word): continue
        seen = []
        for lists in (near, far):
            for i in range(max(map(len, lists), default=0)):
                for l in lists:
                    if i < len(l) and l[i] not in seen and len(seen) < 16: seen.append(l[i])
        if count: rows.append(f"{word}\t{''.join(sorted(count, key=lambda k: -count[k]))}{sum(count.values())}\t{','.join(seen)}")
rows.sort()
with open(out, 'wb') as g:
    with gzip.GzipFile(fileobj=g, mode='wb', compresslevel=9, mtime=0, filename='') as z: z.write(('\n'.join(rows) + '\n').encode())
print(len(rows))
