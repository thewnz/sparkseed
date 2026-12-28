import { generateKeyPairSync } from 'node:crypto';
import { publicKeyOf, signManifest } from '../../scripts/publish-update.mjs';
import { UPDATE_ORIGIN_DOWNLOAD, releaseAssetUrl } from '../../desktop/update-channel.mjs';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
export const testUpdateKey = publicKeyOf(privateKey);
export const signedUpdate = (manifest, sequence = 1) => signManifest(manifest, privateKey, sequence);
export const originDownload = UPDATE_ORIGIN_DOWNLOAD;
export const originAsset = releaseAssetUrl;
