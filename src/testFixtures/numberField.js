import { act, fireEvent } from '@testing-library/react';

export function enterNumber(input, value) {
  act(() => input.focus());
  fireEvent.change(input, { target: { value: String(value) } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

// Height uses 1 mm per horizontal pixel at the normal sensitivity.
export function scrubHeight(input) {
  const start = Number(input.value);
  fireEvent.pointerDown(input, { button: 0, clientX: 0 });
  return height => fireEvent.pointerMove(input, { buttons: 1, clientX: height - start });
}
