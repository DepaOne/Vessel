// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';

// jsdom otherwise drops clientX and keyboard modifiers from pointer events.
if (typeof window !== 'undefined' && !window.PointerEvent) window.PointerEvent = MouseEvent;

// jsdom has no dedicated worker. Exercise the same engine and protocol
// synchronously. The real worker is covered by the Chrome runs.
jest.mock('./execution/workerTransport', () => ({
  createWorkerTransport: () => require('./execution/syncTransport').createSyncTransport()
}));
