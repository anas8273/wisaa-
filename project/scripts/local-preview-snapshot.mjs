import fs from 'node:fs/promises';
import path from 'node:path';

// A local preview must not serve from dist: private packaging replaces that tree.
// Copy only the built public worker and its assets, never bindings or credentials.
export async function snapshotPublic81Preview(root) {
  const source = path.join(root, 'dist/public-draft');
  const output = path.join(root, '.sites-runtime/public81-preview');
  try {
    await fs.access(path.join(source, 'worker.js'));
    await fs.access(path.join(source, 'assets'));
  } catch {
    throw Error('Missing canonical dist/public-draft worker or assets. Run npm run dev to build the local preview; npm run build packages the private site instead.');
  }
  await fs.mkdir(path.dirname(output), {recursive: true});
  const staging = await fs.mkdtemp(path.join(path.dirname(output), 'public81-preview-next-'));
  try {
    await fs.copyFile(path.join(source, 'worker.js'), path.join(staging, 'worker.js'));
    await fs.cp(path.join(source, 'assets'), path.join(staging, 'assets'), {recursive: true});
    await fs.rm(output, {recursive: true, force: true});
    await fs.rename(staging, output);
  } catch (error) {
    await fs.rm(staging, {recursive: true, force: true});
    throw error;
  }
  return output;
}
