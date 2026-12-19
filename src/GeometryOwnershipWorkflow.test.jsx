import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { deriveDesignGeometry } from './domain/deriveDesignGeometry';

const mockOwners = [];
let mockEditor;
jest.mock('./domain/deriveDesignGeometry', () => ({ deriveDesignGeometry: jest.fn(() => { throw new Error('Preparatory owners must stay dormant'); }) }));
jest.mock('./domain/geometryOwnership', () => {
  const actual = jest.requireActual('./domain/geometryOwnership');
  return { ...actual, createGeometryOwner: (...args) => {
    const owner = actual.createGeometryOwner(...args);
    mockOwners.push({ context: args[0], owner });
    return owner;
  } };
});
jest.mock('./components/Cylinder', () => () => <div />);
jest.mock('./components/ProfileEditor', () => props => {
  mockEditor = props;
  return <div>{props.preview}<button onClick={props.onCancel}>Cancel draft</button></div>;
});

beforeEach(() => { mockOwners.length = 0; deriveDesignGeometry.mockClear(); });
const current = () => mockOwners.find(item => item.context === 'current').owner;

test('App publishes immutable edits and undo/redo while viewport changes never invalidate geometry', () => {
  render(<App />);
  const initial = current().getSnapshot();
  expect(initial.design.id).toBeTruthy();
  expect(Object.isFrozen(initial.design)).toBe(true);
  fireEvent(window, new Event('resize'));
  expect(current().getSnapshot()).toBe(initial);
  const input = screen.getByRole('spinbutton', { name: 'Overall height (mm)' });
  fireEvent.change(input, { target: { value: '150' } });
  expect(current().getSnapshot().design.dimensions.height).toBe(150);
  expect(current().getSnapshot().geometryRevision).toBeGreaterThan(initial.geometryRevision);
  fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
  expect(current().getSnapshot().design.dimensions.height).toBe(initial.design.dimensions.height);
  fireEvent.click(screen.getByRole('button', { name: /Redo/ }));
  expect(current().getSnapshot().design.dimensions.height).toBe(150);
  expect(deriveDesignGeometry).not.toHaveBeenCalled();
});

test('published drafts are isolated, discarded on cancel, and do not evaluate unified geometry', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  const committed = current().getSnapshot();
  const draft = mockOwners.find(item => item.context === 'draft').owner;
  const firstDraft = draft.getSnapshot();
  act(() => mockEditor.onChange({ ...mockEditor.initialModel,
    anchors: mockEditor.initialModel.anchors.map((a, i) => i === 1 ? { ...a, x: a.x + 2 } : a) }));
  expect(draft.getSnapshot().revision).toBeGreaterThan(firstDraft.revision);
  expect(current().getSnapshot()).toBe(committed);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel draft' }));
  expect(current().getSnapshot().design.profile).toEqual(committed.design.profile);
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  const drafts = mockOwners.filter(item => item.context === 'draft');
  expect(drafts).toHaveLength(2);
  expect(drafts[1].owner.getSnapshot().revision).toBe(1);
  expect(deriveDesignGeometry).not.toHaveBeenCalled();
});
