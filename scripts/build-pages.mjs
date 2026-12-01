import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as videos, dist as videoDist } from '../ML Infra/scripts/build.mjs';
import { build as diagrams, dist as diagramDist } from '../ML Visualization/scripts/build.mjs';

export const root=dirname(dirname(fileURLToPath(import.meta.url)));
export const output=join(root,'_site');
export async function buildPages(){
  await videos();
  await diagrams();
  await rm(output,{recursive:true,force:true});
  await mkdir(output,{recursive:true});
  // Compose after the video worker is generated so its cache stays video-only.
  await cp(videoDist,output,{recursive:true});
  await cp(diagramDist,join(output,'ml-visualization'),{recursive:true});
  console.log('Pages: video courses at /; ML Visualization at /ml-visualization/');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await buildPages();
