import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProjectFiles from './ProjectFiles';
import { serializeProject } from '../utils/saveLoad';
import { readProject } from '../utils/wareDocument';

const getProject = () => readProject(JSON.parse(JSON.stringify(serializeProject({ volume: 250 })))).document;
const makeHandle = name => ({ name, createWritable: jest.fn().mockResolvedValue({ write: jest.fn().mockResolvedValue(), close: jest.fn().mockResolvedValue(), abort: jest.fn() }) });
afterEach(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; jest.restoreAllMocks(); });

test('names a project, chooses a destination, reuses it for Save, and chooses a new file for Save as', async () => {
  const first = makeHandle('Cup.json'), second = makeHandle('Cup revision.json');
  window.showSaveFilePicker = jest.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  render(<ProjectFiles getProject={getProject} onLoad={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Cup' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
  await screen.findByText('Saved Cup.json');
  expect(window.showSaveFilePicker).toHaveBeenCalledWith(expect.objectContaining({ suggestedName: 'Cup.json' }));
  const writable = await first.createWritable.mock.results[0].value;
  expect(JSON.parse(writable.write.mock.calls[0][0]).name).toBe('Cup');
  fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
  await screen.findByText('Saved Cup.json');
  expect(window.showSaveFilePicker).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Save as…' }));
  await screen.findByText('Saved Cup revision.json');
  expect(screen.getByLabelText('Project name')).toHaveValue('Cup revision');
});

test('picker cancellation is silent; write failure reports an error and aborts the stream', async () => {
  const handle = makeHandle('Cup.json');
  const stream = { write: jest.fn().mockRejectedValue(new Error('Disk full')), close: jest.fn(), abort: jest.fn().mockResolvedValue() };
  handle.createWritable.mockResolvedValue(stream);
  window.showSaveFilePicker = jest.fn().mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError')).mockResolvedValueOnce(handle);
  render(<ProjectFiles getProject={getProject} onLoad={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save', exact: true })).toBeEnabled());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Disk full');
  expect(stream.abort).toHaveBeenCalled();
  expect(stream.close).not.toHaveBeenCalled();
});

test('opens an existing file and saves back to it; invalid files leave the loaded project untouched', async () => {
  const onLoad = jest.fn(), handle = makeHandle('Existing cup.json');
  handle.getFile = jest.fn().mockResolvedValue({ name: handle.name, text: async () => JSON.stringify(getProject()) });
  window.showSaveFilePicker = jest.fn();
  window.showOpenFilePicker = jest.fn().mockResolvedValue([handle]);
  render(<ProjectFiles getProject={getProject} onLoad={onLoad} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open…' }));
  await screen.findByText('Opened Existing cup.json');
  expect(onLoad).toHaveBeenCalledWith(expect.objectContaining({ volume: 250 }));
  fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
  await screen.findByText('Saved Existing cup.json');
  expect(window.showSaveFilePicker).not.toHaveBeenCalled();
  handle.getFile.mockResolvedValue({ name: 'Broken.json', text: async () => '{}' });
  fireEvent.click(screen.getByRole('button', { name: 'Open…' }));
  await screen.findByRole('alert');
  expect(onLoad).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Project name')).toHaveValue('Existing cup');
});

test('fallback downloads with the chosen name and explains browser-controlled locations', async () => {
  URL.createObjectURL = jest.fn(() => 'blob:test');
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  render(<ProjectFiles getProject={getProject} onLoad={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'My cup' } });
  fireEvent.click(screen.getByRole('button', { name: 'Download' }));
  await screen.findByText('Download started: My cup.json');
  expect(click.mock.instances[0].download).toBe('My cup.json');
  expect(screen.getByText(/browser’s download location/)).toBeInTheDocument();
});
