import { render, screen } from '@testing-library/react';
import { AiBubble } from './AiBubble';
import { c } from './content';

describe('AiBubble', () => {
  it('shows the line, an optional reaction and says who is talking, without its own live region', () => {
    const { container } = render(
      <AiBubble line="I'm 92% sure this is a tent!" lead="Told you!">
        <p data-testid="prediction">Your model says: Tent</p>
      </AiBubble>,
    );
    expect(screen.getByTestId('ai-line')).toHaveTextContent("I'm 92% sure this is a tent!");
    expect(screen.getByTestId('ai-reaction')).toHaveTextContent('Told you!');
    expect(screen.getByTestId('ai-bubble')).toHaveTextContent(c.chat.speaker);
    expect(screen.getByTestId('prediction')).toBeInTheDocument();
    // Spoken through the shared announcer with the toast instead (no second live region).
    expect(container.querySelector('[aria-live]')).toBeNull();
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('leaves the reaction out when there is none', () => {
    render(<AiBubble line="Only a few tiles up. I'd just be guessing." />);
    expect(screen.queryByTestId('ai-reaction')).toBeNull();
  });
});
