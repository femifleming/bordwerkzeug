// Writes the folder of documents and the Notes-app export that the import self-test reads. Invented people only.
import fs from 'fs';
import path from 'path';
const out = process.argv[2];
const long = (w, n = 14) => Array.from({ length: n }, (_, i) => `${w} sentence number ${i + 1} speaks about tide pools and listening.`).join(' ');
const put = (rel, text) => { const p = path.join(out, 'fixture', rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
export const ORCA = '.........................\n.#.HELLO.#...............\n...D4....................\n....:03C.................\n.........................';
put('Ada_CV.txt', 'Ada Example\nCurriculum vitae\n\nEducation\nSchool of Sound, 2020\n\nPerformances\nTide Hall, 2025\n');
put('Tide_House_Residency/Ada_Artist_Statement.txt', 'Artist Statement\n\n' + long('Statement') + '\n');
put('Tide_House_Residency/Ada_Proposal.md', 'Proposal\n\n' + long('Proposal') + '\n');
put('Tide_House_Residency/demo.wav', '');
put('Spatial Open Call/open call.txt', 'Open call: Immersive Audio Exhibition\nWe invite artists to submit multichannel works.\nDeadline: 30 January 2031.\nTo apply, send a statement (max 300 words).\n');
put('Gmail - Your 2027 Wave Works Research and Production Program Application submission.txt', ['Your 2027 Wave Works Research and Production Program Application submission', 'Notifications <n@example.org>  Tue, Dec 1, 2026 at 3:07 PM', '', '  Thanks for your submission!', '  Your responses', '', '  Contact First Name', '  Ada', '',
  'Artist Statement', long('Receipt statement'), '', 'Project Title', 'Static', 'Project Description (1)', long('Project'), '', '  Make your own Fillout form'].join('\n'));
put('Patches/drums.orca', ORCA + '\n');
put('Patches/saw.scd', '(\nSynthDef(\\saw, { |out = 0, freq = 220|\n\tOut.ar(out, Saw.ar(freq) * 0.1);\n}).add;\n)\n');
fs.writeFileSync(path.join(out, 'notes-fixture.json'), JSON.stringify({ errors: 0, notes: [
  { id: 'x-coredata://A/1', name: 'Tide table', folder: 'Notes', created: 1700000000000, modified: 1700000100000, locked: false, html: '<div><h1>Tide table</h1></div><div>High water at nine &amp; low water at three.</div><div><br></div><ul><li>bring boots</li><li>bring a recorder</li></ul>' },
  { id: 'x-coredata://A/2', name: 'bells', folder: 'Sketches', created: 1700000200000, modified: 1700000300000, locked: false, html: '<div>' + ORCA.split('\n').join('</div><div>') + '</div>' },
  { id: 'x-coredata://A/3', name: 'secret', folder: 'Notes', created: 1, modified: 1, locked: true, html: '' },
] }));
