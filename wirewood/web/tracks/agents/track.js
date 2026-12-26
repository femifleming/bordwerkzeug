// agents: a model, some tools and a loop, then what it knows, what it may do, and how it fails. Every model here is pretend.
//   kit.js  the pretend model (a step file)   lessons-loop.js, lessons-know.js, lessons-loose.js   extras.js  puzzles, playground
import { pythonBench } from '../../core/benches/python.js';
import loop from './lessons-loop.js';
import know from './lessons-know.js';
import loose from './lessons-loose.js';
import { puzzles, playground } from './extras.js';
import { PRETEND } from './kit.js';

export default {
  id: 'agents', name: 'agents', tagline: 'a model that picks the next step, and the code that keeps it in line', glyph: '⟳', color: '#9fc4b0', ink: '#10201a', order: 40, hp: 10,
  lang: 'python',
  about: `<p>Build an agent from nothing: tools, the loop, memory, search, the Model Context Protocol, permissions, teams and a coding
    agent. No key and no network needed: a pretend model reads from a script, in the shape of the real API.</p>`,
  benches: { python: pythonBench({ seconds: 15, files: { 'pretend.py': PRETEND } }) },
  lessons: [...loop, ...know, ...loose],
  puzzles,
  playground,
  links: [
    ['Claude: tool use', 'https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview'],
    ['Claude: the Messages API', 'https://platform.claude.com/docs/en/api/messages'],
    ['Model Context Protocol: overview', 'https://modelcontextprotocol.io/specification/2026-07-28/basic/index'],
    ['MCP: tools', 'https://modelcontextprotocol.io/specification/2026-07-28/server/tools'],
    ['MCP: stdio', 'https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio'],
    ['Anthropic: building effective agents', 'https://www.anthropic.com/engineering/building-effective-agents'],
  ],
  tests: [{ name: 'lesson ids are unique', run: async () => new Set([...loop, ...know, ...loose].map(l => l.id)).size === 11 || 'ids repeat or a lesson is missing' }],
};
