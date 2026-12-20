/* eslint-disable testing-library/no-node-access, testing-library/no-container -- Tests inspect SVG path and control point coordinates without ARIA roles. */
import { render, screen } from '@testing-library/react';
import ContainerSVG, { buildSideProfilePath, getSideProfileScale } from './ContainerSVG';
import { deriveDesignGeometry } from '../domain/deriveDesignGeometry';
import { prepareDisplay } from '../rendering/displayPreparation';
import { installTestGrowth } from '../testFixtures/installTestGrowth';
import { growthDesign } from '../testFixtures/ordered/growthProfiles';

beforeAll(installTestGrowth);

function displayFor(id) {
    const result = deriveDesignGeometry(growthDesign(id));
    return { payload: prepareDisplay(result, { mode: 'section', quality: 'full', roughness: 0 }),
        measurements: result.physicalMeasurements, freshness: 'current' };
}

test('measured material controls labels even without capacity, while collision leaves the exterior open', () => {
    const crown = displayFor('deep-crown');
    const { container, rerender } = render(<ContainerSVG display={crown} showDimensions showFillLine
        height={59} diameter={92} fillLine={{ radius: 40, y: 55 }} />);
    expect(screen.getByRole('img', { name: /Overall height 65.4.*diameter 92.0/ })).toBeInTheDocument();
    expect(container.querySelector('line')).toBeNull();
    expect(container.querySelector('path').getAttribute('d')).toMatch(/ Z$/);
    const collision = displayFor('rim-collision');
    rerender(<ContainerSVG display={collision} showDimensions />);
    expect(screen.getByRole('img', { name: /Exterior height 60.0/ })).toBeInTheDocument();
    expect(container.querySelector('path').getAttribute('d')).not.toMatch(/ Z$/);
    expect(container.querySelector('g')).toHaveAttribute('fill', 'none');
    rerender(<ContainerSVG display={{ ...collision, freshness: 'retained', measurements: null }} showDimensions />);
    expect(screen.queryByRole('img', { name: /Exterior height/ })).toBeNull();
    rerender(<ContainerSVG display={null} showDimensions />);
    expect(container.querySelector('path')).toHaveAttribute('d', '');
});

test('compound SVG paths preserve every independently closed loop without bridging a void', () => {
    const source = displayFor('growth-collapse');
    const payload = { ...source.payload, rings: [5, 5], profile: new Float64Array([
        0, 0, 30, 0, 30, 60, 0, 60, 0, 0, 10, 10, 10, 20, 20, 20, 20, 10, 10, 10
    ]) };
    const { container } = render(<ContainerSVG display={{ ...source, payload }} showDimensions />);
    expect(container.querySelector('g')).toHaveAttribute('fill-rule', 'evenodd');
    const paths = container.querySelectorAll('#container path');
    expect(paths).toHaveLength(2);
    expect(paths[0].getAttribute('d')).toMatch(/ Z M .* Z$/);
    expect(paths[1].getAttribute('d')).toBe(paths[0].getAttribute('d'));
    expect(screen.queryByRole('img', { name: /Overall height/ })).toBeNull();
});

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
