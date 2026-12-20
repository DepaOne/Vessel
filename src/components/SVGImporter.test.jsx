import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import SVGImporter from './SVGImporter';

const chain = '<line x1="5" y1="60" x2="37" y2="60"/><line x1="37" y1="60" x2="37" y2="0"/>';
const points = [{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 32, y: 60 }];
const source = { kind: 'sampled', points, sectionKind: 'complete-exterior' };
const success = /SVG imported successfully/;

function upload(markup) {
    const svg = new File([`<svg>${markup}</svg>`], 'profile.svg', { type: 'image/svg+xml' });
    fireEvent.change(screen.getByLabelText('Select SVG profile'), { target: { files: [svg] } });
}

test('a connected chain uses each joint once, with success and point details only after verified acceptance', async () => {
    const props = { revision: 4, acceptedProfile: { kind: 'default' }, onProfileImported: jest.fn(() => true) };
    const view = render(<SVGImporter {...props} importing />);
    upload(chain);
    await screen.findByText(/Checking imported profile/);
    expect(props.onProfileImported).toHaveBeenCalledWith(points, { sectionKind: 'complete-exterior' });
    expect(screen.queryByText(success)).toBeNull();
    expect(screen.queryByText('Show Point Data')).toBeNull();
    view.rerender(<SVGImporter {...props} acceptedProfile={source} revision={5} />);
    expect(screen.getByText(success)).toBeInTheDocument();
    expect(screen.getByText('Show Point Data')).toBeInTheDocument();
    view.rerender(<SVGImporter {...props} revision={6} />);
    expect(screen.queryByText(success)).toBeNull();
});

test('a failed replacement matching the previous profile cannot claim success even after clearing the failure', async () => {
    const props = { revision: 4, acceptedProfile: source, onProfileImported: jest.fn(() => true) };
    const view = render(<SVGImporter {...props} importing />);
    upload('<polyline points="0,60 32,60 32,0"/>');
    await screen.findByText(/Checking imported profile/);
    view.rerender(<SVGImporter {...props} importFailure="invalid-reply" />);
    expect(screen.queryByText(success)).toBeNull();
    view.rerender(<SVGImporter {...props} />);
    expect(screen.queryByText(success)).toBeNull();
    expect(screen.queryByText('Show Point Data')).toBeNull();
});

test.each([
    [chain.replace('x1="37"', 'x1="38"'), /one connected path/],
    [chain.replace('x2="37"', 'x2="37mm"'), /Invalid SVG coordinate/],
    ['<polyline points="0 60 32 60 32 0 9"/>', /complete x and y pairs/],
    ['<polyline points="0 60 32junk 60 32 0"/>', /Invalid SVG coordinate/]
])('rejects malformed or disconnected geometry without submitting a candidate · %s', async (markup, message) => {
    const onProfileImported = jest.fn();
    render(<SVGImporter onProfileImported={onProfileImported} />);
    upload(markup);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onProfileImported).not.toHaveBeenCalled();
    expect(screen.queryByText(success)).toBeNull();
});
