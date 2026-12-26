import { pythonBench } from '../../core/benches/python.js';
import language1 from './lessons-language-1.js';
import language2 from './lessons-language-2.js';
import programs1 from './lessons-programs-1.js';
import programs2 from './lessons-programs-2.js';
import deep from './lessons-deep.js';
export default { id: 'python', name: 'python', benches: { python: pythonBench() }, lessons: [...language1, ...language2, ...programs1, ...programs2, ...deep] };
