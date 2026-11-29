import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const inputs = JSON.parse(fs.readFileSync(path.join(root, 'release-inputs.json'), 'utf8'));
const verification = JSON.parse(fs.readFileSync(path.join(root, 'out/mac-native-verification.zip.json'), 'utf8'));
const reportFile = path.join(root, 'out/mac-publication.zip.json');
const report = { startedAt: new Date().toISOString(), repository: inputs.catalogRepository, assets: [] };
const save = () => fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
function gh(args) {
  const result = spawnSync('gh', args, { encoding: 'utf8', timeout: 600000, killSignal: 'SIGKILL' });
  if (result.error || result.status !== 0) throw Error(`gh ${args[0]} failed: ${result.error || result.stderr}`);
  return result.stdout;
}
const candidates = inputs.plugins.map(plugin => {
  const filename = `${plugin.label.replace(/[^\w.-]+/g, '-')}-${plugin.version}-darwin-arm64.zip`;
  const file = path.join(root, 'out', filename);
  const receipt = JSON.parse(fs.readFileSync(file + '.json', 'utf8'));
  const check = verification.checks.find(row => row.id === plugin.id);
  const sha256 = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (!check?.passed || !check.nativeIcon || !check.signatureAfterIcon || !receipt.nativeSmoke || !receipt.nativeIcon || check.archiveSha256 !== sha256 || receipt.sha256 !== sha256 || receipt.size !== fs.statSync(file).size || receipt.platform !== 'darwin-arm64' || receipt.version !== plugin.version || receipt.tag !== plugin.releaseTag) throw Error(`${plugin.id}: publication verification failed`);
  return { plugin, filename, file, receipt };
});
save();
try {
  for (const { plugin, filename, file, receipt } of candidates) {
    const endpoint = `repos/${inputs.catalogRepository}/releases/tags/${plugin.releaseTag}`;
    let release = JSON.parse(gh(['api', endpoint]));
    if (release.draft || release.prerelease) throw Error(`${plugin.id}: target must be a public stable release`);
    const existing = release.assets.find(asset => asset.name === filename);
    if (existing && (existing.digest !== `sha256:${receipt.sha256}` || existing.size !== receipt.size)) throw Error(`${filename}: existing asset differs; refusing overwrite`);
    if (!existing) gh(['release', 'upload', plugin.releaseTag, file, '--repo', inputs.catalogRepository]);
    release = JSON.parse(gh(['api', endpoint]));
    const asset = release.assets.find(asset => asset.name === filename);
    if (asset?.state !== 'uploaded' || asset.size !== receipt.size || asset.digest !== `sha256:${receipt.sha256}`) throw Error(`${filename}: GitHub digest/size verification failed`);
    report.assets.push({ id: plugin.id, version: plugin.version, name: filename, url: asset.browser_download_url, sha256: receipt.sha256, size: receipt.size, executable: receipt.executable, verified: true });
    save();
    console.log(`${plugin.id}: published and checksum verified`);
  }
  report.finishedAt = new Date().toISOString();
  report.passed = report.assets.length === inputs.plugins.length;
  save();
} catch (error) {
  report.error = error.message;
  save();
  throw error;
}
