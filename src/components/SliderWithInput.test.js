import { fireEvent, render, screen } from '@testing-library/react';
import SliderWithInput from './SliderWithInput';

test('allows an empty number field while editing and restores it on blur', () => {
    const onChange = jest.fn();
    render(
        <SliderWithInput
            id="thickness"
            label="Thickness (mm)"
            min={0.1}
            max={10}
            value={1}
            onChange={onChange}
        />
    );

    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '' } });

    expect(input.value).toBe('');
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.blur(input);
    expect(input.value).toBe('1');
});

test('reports range drag boundaries and number confirmation boundaries', () => {
    const onChange = jest.fn();
    const onInteractionStart = jest.fn();
    const onInteractionEnd = jest.fn();
    render(
        <SliderWithInput
            id="thickness"
            label="Thickness (mm)"
            min={0.1}
            max={10}
            value={1}
            onChange={onChange}
            onInteractionStart={onInteractionStart}
            onInteractionEnd={onInteractionEnd}
        />
    );

    const range = screen.getByRole('slider');
    fireEvent.pointerDown(range);
    fireEvent.change(range, { target: { value: '2' } });
    fireEvent.pointerUp(range);
    expect(onInteractionStart).toHaveBeenCalledTimes(1);
    expect(onInteractionEnd).toHaveBeenCalledTimes(1);

    const number = screen.getByRole('spinbutton');
    fireEvent.change(number, { target: { value: '3' } });
    expect(onChange).toHaveBeenCalledWith(3);
    expect(onInteractionStart).toHaveBeenCalledTimes(1);
    expect(onInteractionEnd).toHaveBeenCalledTimes(1);
});

test('emits numeric values for valid edits', () => {
    const onChange = jest.fn();
    render(
        <SliderWithInput
            id="thickness"
            label="Thickness (mm)"
            min={0.1}
            max={10}
            value={1}
            onChange={onChange}
        />
    );

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '2.5' } });
    expect(onChange).toHaveBeenCalledWith(2.5);
});