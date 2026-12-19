import React, { useEffect, useState } from 'react';

const SliderWithInput = ({ id, label, min, max, step = 1, value, onChange, disabled = false, onInteractionStart, onInteractionEnd }) => {
  const [inputValue, setInputValue] = useState(String(value));

  useEffect(() => {
    setInputValue(String(value));
  }, [value]);

  const handleSliderChange = (e) => {
    const newValue = parseFloat(e.target.value);
    setInputValue(String(newValue));
    onChange(Number(newValue.toFixed(2)));
  };

  const handleInputChange = (e) => {
    const rawValue = e.target.value;
    setInputValue(rawValue);
    if (rawValue === '') return;

    let newValue = parseFloat(rawValue);
    if (!Number.isFinite(newValue)) return;

    newValue = Math.min(Math.max(newValue, min), max);
    onChange(Number(newValue.toFixed(2)));
  };

  return (
    <div className="slider-with-input">
      <label htmlFor={id}>{label}</label>
      <div className="slider-input-wrapper">
        <input
          type="range"
          id={id}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={handleSliderChange}
          onPointerDown={onInteractionStart}
          onPointerUp={onInteractionEnd}
          onPointerCancel={onInteractionEnd}
          onKeyDown={(event) => {
            if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) onInteractionStart?.();
          }}
          onKeyUp={(event) => {
            if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) onInteractionEnd?.();
          }}
        />
        <input
          type="number"
          aria-label={label}
          value={inputValue}
          onChange={handleInputChange}
          step={step}
          min={min}
          max={max}
          disabled={disabled}
          onBlur={() => {
            if (inputValue === '') setInputValue(String(value));
          }}
        />
      </div>
    </div>
  );
};

export default SliderWithInput;