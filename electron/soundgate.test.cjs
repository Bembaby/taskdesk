const test = require('node:test');
const assert = require('node:assert/strict');
const gate = require('./soundgate.cjs');

const profile = (...items) => ({ SPAudioDataType: [{ _name: 'coreaudio_device', _items: items }] });
// A macOS VM: one virtual device that is the default output and has inputs.
const VM = profile({ _name: 'Apple Virtual Sound Device', coreaudio_default_audio_output_device: 'spaudio_yes', coreaudio_device_input: 2, coreaudio_device_output: 2 });
// A MacBook: speakers (output only) and a separate microphone.
const LAPTOP = profile(
  { _name: 'MacBook Pro Microphone', coreaudio_default_audio_input_device: 'spaudio_yes', coreaudio_device_input: 1 },
  { _name: 'MacBook Pro Speakers', coreaudio_default_audio_output_device: 'spaudio_yes', coreaudio_device_output: 2 },
);

test('outputHasInput: only the default output device counts', () => {
  assert.equal(gate.outputHasInput(VM), true);
  assert.equal(gate.outputHasInput(LAPTOP), false);
  assert.equal(gate.outputHasInput({}), false);
});

test('allowed: no sound on a duplex output device until the microphone is granted (#1374)', async () => {
  const run = (o) => (gate._reset(), gate.allowed({ platform: 'darwin', devices: async () => VM, ...o }));
  assert.equal(await run({ micStatus: () => 'not-determined' }), false);
  assert.equal(await run({ micStatus: () => 'denied' }), false);
  assert.equal(await run({ micStatus: () => 'granted' }), true);
  assert.equal(await run({ micStatus: () => 'not-determined', devices: async () => LAPTOP }), true);
  assert.equal(await run({ micStatus: () => 'not-determined', devices: async () => Promise.reject(new Error('x')) }), true);
  gate._reset();
  assert.equal(await gate.allowed({ platform: 'win32', micStatus: () => 'not-determined', devices: async () => VM }), true);
});
