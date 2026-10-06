import path from 'node:path';
import { startServer } from '../../../tools/ui-framework-tools/scripts/server.mjs';

const root = process.env.FRAMEWORK_ARTIFACT_ROOT;
if (!root || !path.isAbsolute(root)) throw new Error('An absolute, explicit artifact root is required');
const server = await startServer({ root, port: 0 });
console.log(JSON.stringify({ ready: true, url: `http://127.0.0.1:${server.address().port}`, root }));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(() => process.exit(0)));
