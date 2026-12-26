import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const catalog=JSON.parse(fs.readFileSync('docs/fish-models.json'));
test('both views load the same 149 Studio models without overrides',()=>{
  assert.equal(Object.keys(catalog.models).length,149);
  assert.ok(!catalog.previewMeshes);
  for(const path of ['docs/index.html','docs/fish-viewer/index.html']){
    const page=fs.readFileSync(path,'utf8');
    assert.match(page,/fish-library\.mjs/);
    assert.doesNotMatch(page,/\.glb\?v=/);
  }
});
import { triangles } from '../docs/fish-geometry.mjs';

test('every Studio template produces finite, complete triangles with colors',()=>{
  let total = 0;
  for (const [id,parts] of Object.entries(catalog.models)) {
    const {positions,colors} = triangles(parts);
    assert.ok(positions.every(Number.isFinite),id);
    assert.equal(positions.length,9*colors.length,id);
    assert.ok(colors.length && colors.every(c=>/^[0-9a-f]{6}$/.test(c)),id);
    total += parts.length;
  }
  assert.equal(total,18891);
  assert.ok(Object.values(catalog.models).flat().every(p=>!p.mesh)); // every fish is plain parts now
  assert.equal(triangles(catalog.models.atlantic_spadefish).colors.length,1064);
});

test('rotated Studio wedges share exact seam vertices with adjacent blocks',()=>{
  const shape={size:[2,2,2],frame:[2,3,4,0,-1,0,1,0,0,0,0,1],color:'ffffff'};
  const vertices=part=>{
    const {positions}=triangles([part]);
    return new Set(Array.from({length:positions.length/3},(_,i)=>positions.slice(3*i,3*i+3).join(',')));
  };
  const wedge=vertices({...shape,shape:'WedgePart'});
  const block=vertices({...shape,shape:'Part',frame:[4,...shape.frame.slice(1)]});
  assert.equal(wedge.size,6);
  assert.equal([...wedge].filter(x=>block.has(x)).length,4);
  assert.ok(wedge.has('1,2,5') && !wedge.has('1,2,3'));
});
test('Barreleye shows two moving eyes under a transparent dome',()=>{
  const parts=catalog.models.barreleye;
  const dome=parts.filter(p=>p.name==='DomeHead');
  assert.equal(dome.length,55);
  assert.ok(dome.every(p=>p.opacity===0.35 && !p.joint));
  assert.equal(parts.filter(p=>p.name?.startsWith('EyeIris') && p.joint).length,2);
  assert.equal(parts.filter(p=>p.joint).length,42);
  assert.equal(triangles(parts).colors.length,1680);
});
