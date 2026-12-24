import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { nextOtpValue, OtpInput } from '../src/ui/OtpInput';

describe('nextOtpValue', () => {
  it('keeps only digits, up to the code length', () => {
    expect(nextOtpValue('', '12a3', 6)).toBe('123');
    expect(nextOtpValue('', '123456', 6)).toBe('123456');
  });

  it('takes the code out of a pasted SMS', () => {
    expect(nextOtpValue('', 'Your FLP code is 123 456', 6)).toBe('123456');
    expect(nextOtpValue('12', '12654321', 6)).toBe('654321');
  });

  it('ignores an extra digit typed on a full code', () => {
    expect(nextOtpValue('123456', '1234567', 6)).toBe('123456');
  });
});

function Harness({ onComplete }: { onComplete: (code: string) => void }) {
  const [code, setCode] = useState('');
  return <OtpInput value={code} onChange={setCode} onComplete={onComplete} autoFocus={false} />;
}

describe('OtpInput', () => {
  it('shows each digit in its own box and reports a complete code once', async () => {
    const onComplete = jest.fn();
    await render(<Harness onComplete={onComplete} />);

    await fireEvent.changeText(screen.getByLabelText('OTP code'), '12');
    expect(screen.getByText('1')).toBeOnTheScreen();
    expect(screen.getByText('2')).toBeOnTheScreen();
    expect(onComplete).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('OTP code'), 'Code: 987654');
    expect(onComplete).toHaveBeenCalledWith('987654');
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
