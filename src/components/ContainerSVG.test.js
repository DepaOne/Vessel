import { render, screen } from '@testing-library/react';
import ContainerSVG, { buildSideProfilePath, getSideProfileScale } from './ContainerSVG';

const profile = [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 100 },
    { x: 18, y: 100 },
    { x: 18, y: 2 },
    { x: 0, y: 2 }
];

test('fits short cups smaller than tall profiles', () => {
    const cupScale = getSideProfileScale(1440, 900, 105, 118);
    const tallScale = getSideProfileScale(1440, 900, 200, 100);

    expect(105 * cupScale).toBeLessThan(900 * 0.63);
    expect(118 * cupScale).toBeLessThan(1440 * 0.63);
    expect(200 * tallScale).toBeGreaterThan(900 * 0.7);
});

test('builds a closed side profile path', () => {
    expect(buildSideProfilePath(profile, 500, 700, 2)).toMatch(/^M 500 /);
    expect(buildSideProfilePath(profile, 500, 700, 2)).toMatch(/ Z$/);
});

test('renders mirrored wall paths and an optional fill line', () => {
    const { container } = render(
        <ContainerSVG
            height={100}
            diameter={40}
            strokeWidth={2}
            strokeColor="#363636"
            rimRadius={0}
            fillLine={{ y: 90, radius: 18 }}
            showFillLine
            viewportWidth={800}
            viewportHeight={600}
        />
    );

    expect(screen.getByRole('img', { name: 'Side profile of vessel' })).toBeInTheDocument();
    expect(container.querySelectorAll('#container g path')).toHaveLength(2);
    expect(container.querySelectorAll('line')).toHaveLength(1);
});
