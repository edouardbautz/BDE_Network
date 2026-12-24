import { Component, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMenuOnDemand, type MenuStart } from './menu-button';
import { onDemand, useOnDemand, type OnDemand } from './on-demand';

/** What opens on a click is fetched after the page: whatever the moment of the click, it opens, and nothing on screen says it was not there. */

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function deferred<P>() {
  let give!: (component: (props: P) => ReactNode) => void;
  let fail!: (error: Error) => void;
  const load = vi.fn(
    () =>
      new Promise<(props: P) => ReactNode>((resolve, reject) => {
        give = resolve;
        fail = reject;
      }),
  );
  return {
    load,
    give: (component: (props: P) => ReactNode) => give(component),
    fail: (error: Error) => fail(error),
  };
}

const FakeMenu = ({ defaultOpen, autoFocus }: MenuStart) => (
  <>
    <button type="button" autoFocus={autoFocus}>
      Real
    </button>
    {defaultOpen && <div role="menu" />}
  </>
);

function Holder({ part }: { part: OnDemand<MenuStart> }) {
  const { Menu, start, standIn } = useMenuOnDemand(part);
  return Menu ? <Menu {...start} /> : <button {...standIn}>Stand-in</button>;
}

const press = (name: string) => {
  const button = screen.getByRole('button', { name });
  fireEvent.pointerDown(button);
  fireEvent.pointerUp(button);
  fireEvent.click(button);
};

describe('a menu fetched after the page', () => {
  it('is fetched once, whatever the number of buttons, and takes their place closed', async () => {
    const { load, give } = deferred<MenuStart>();
    const part = onDemand(load);
    render(
      <>
        <Holder part={part} />
        <Holder part={part} />
      </>,
    );
    expect(screen.getAllByRole('button', { name: 'Stand-in' })).toHaveLength(2);
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    await act(async () => give(FakeMenu));
    expect(screen.getAllByRole('button', { name: 'Real' })).toHaveLength(2);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('waits for the page to be loaded, then for a moment, and comes at once when somebody goes for it', () => {
    vi.useFakeTimers();
    const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const { load } = deferred<MenuStart>();
    const part = onDemand(load);
    const { unmount } = render(
      <>
        <Holder part={part} />
        <Holder part={part} />
      </>,
    );
    vi.advanceTimersByTime(10_000);
    expect(load).not.toHaveBeenCalled();
    fireEvent.load(window);
    vi.advanceTimersByTime(400);
    expect(load).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(load).toHaveBeenCalledTimes(1);
    unmount();

    for (const go of [fireEvent.pointerEnter, fireEvent.focus]) {
      const other = deferred<MenuStart>();
      const view = render(<Holder part={onDemand(other.load)} />);
      expect(other.load).not.toHaveBeenCalled();
      go(screen.getByRole('button'));
      expect(other.load).toHaveBeenCalledTimes(1);
      view.unmount();
    }
    state.mockRestore();
    vi.useRealTimers();
  });

  it('opens as soon as it is there when somebody clicked before', async () => {
    const { load, give } = deferred<MenuStart>();
    render(<Holder part={onDemand(load)} />);
    press('Stand-in');
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => give(FakeMenu));
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it.each(['ArrowDown', 'ArrowUp'])(
    'opens with %s too, without scrolling the page',
    async (key) => {
      const { load, give } = deferred<MenuStart>();
      render(<Holder part={onDemand(load)} />);
      expect(fireEvent.keyDown(screen.getByRole('button'), { key })).toBe(false);
      expect(fireEvent.keyDown(screen.getByRole('button'), { key: 'a' })).toBe(true);
      await act(async () => give(FakeMenu));
      expect(screen.getByRole('menu')).toBeInTheDocument();
    },
  );

  it('does not take the place of a button that is being pressed: the click is not lost', async () => {
    const { load, give } = deferred<MenuStart>();
    render(<Holder part={onDemand(load)} />);
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    const button = screen.getByRole('button');
    fireEvent.pointerDown(button);
    await act(async () => give(FakeMenu));
    expect(button).toBeInTheDocument();
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('gives the focus to the button of the menu when its own had it, and only then', async () => {
    for (const focused of [true, false]) {
      const { load, give } = deferred<MenuStart>();
      const { unmount } = render(<Holder part={onDemand(load)} />);
      if (focused) act(() => screen.getByRole('button').focus());
      await vi.waitFor(() => expect(load).toHaveBeenCalled());
      await act(async () => give(FakeMenu));
      expect(document.activeElement === screen.getByRole('button', { name: 'Real' })).toBe(focused);
      unmount();
    }
  });
});

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? <p>The error page</p> : this.props.children;
  }
}

describe('when it cannot be fetched', () => {
  const Asked = ({ part, wanted }: { part: OnDemand<object>; wanted: boolean }) => {
    const { Loaded } = useOnDemand(part, wanted);
    return Loaded ? <Loaded /> : <p>Waiting</p>;
  };

  it('says nothing while nobody asked, tries again on the click, and only then is an error of the page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { load, fail, give } = deferred<object>();
    const part = onDemand(load);
    const view = (wanted: boolean) => (
      <Boundary>
        <Asked part={part} wanted={wanted} />
      </Boundary>
    );
    const { rerender } = render(view(false));
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await act(async () => fail(new Error('gone')));
    expect(screen.getByText('Waiting')).toBeInTheDocument();

    rerender(view(true));
    expect(load).toHaveBeenCalledTimes(2);
    await act(async () => fail(new Error('gone')));
    expect(screen.getByText('The error page')).toBeInTheDocument();

    cleanup();
    render(view(true));
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(3));
    await act(async () => give(() => <p>There</p>));
    expect(screen.getByText('There')).toBeInTheDocument();
  });
});

describe('a page with many buttons', () => {
  it('draws again, when it arrives, only the ones somebody goes for', async () => {
    const drawn = vi.fn();
    const One = ({ part, near }: { part: OnDemand<object>; near: boolean }) => {
      const { Loaded } = useOnDemand(part, false, near);
      drawn(near);
      return Loaded ? <Loaded /> : null;
    };
    const { load, give } = deferred<object>();
    const part = onDemand(load);
    render(
      <>
        <One part={part} near={false} />
        <One part={part} near={false} />
        <One part={part} near />
      </>,
    );
    drawn.mockClear();
    void part.fetch();
    await act(async () => give(() => <p>There</p>));
    expect(screen.getAllByText('There')).toHaveLength(1);
    expect(drawn.mock.calls).toEqual([[true]]);
  });
});
