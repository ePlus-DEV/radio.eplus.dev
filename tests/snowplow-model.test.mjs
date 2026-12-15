import test from 'node:test';
import assert from 'node:assert/strict';
import { projectSnowPlow, PLOW_MODEL_WIDTH, PLOW_MODEL_HEIGHT, PLOW_MODEL_FRAMES } from '../utils/snowplow-model.mjs';
import { SNOW_PLOW_LENGTH } from '../utils/snow-accumulation.mjs';

test('projected 3D vehicle fits the canvas and simulated exit length', () => {
  assert.equal(PLOW_MODEL_WIDTH, SNOW_PLOW_LENGTH);
  for(let i=0;i<PLOW_MODEL_FRAMES;i++){
    const faces = projectSnowPlow(i);
    assert.ok(faces.length > 40);
    assert.ok(faces.every(face => face.points.length >= 3 && Number.isFinite(face.depth)));
    assert.ok(faces.every((face,j) => j === 0 || face.depth >= faces[j-1].depth));
    for(const face of faces) for(const [x,y] of face.points){
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
      assert.ok(x >= -PLOW_MODEL_WIDTH && x <= 0, 'x outside sprite: ' + x);
      assert.ok(y >= -PLOW_MODEL_HEIGHT && y <= 0, 'y outside sprite: ' + y);
    }
  }
});
test('shaded faces and wheel/beacon frames are distinct and deterministic', () => {
  const first = projectSnowPlow(0);
  assert.ok(new Set(first.map(f=>f.color)).size > 15);
  assert.deepEqual(projectSnowPlow(0),first);
  assert.notDeepEqual(projectSnowPlow(1),first);
});
