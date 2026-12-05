import { useState, type ComponentProps } from 'react';
import { ClipboardCopy, ListChecks } from 'lucide-react';
import { useToast } from '../../app/toasts';
import { plural } from '../../lib/format';
import { TaskList } from './TaskList';

/**
 * A task list with a select mode, for copying chosen tasks as Markdown into a prompt or a
 * document (ADR-0030). The main process writes the text and the clipboard.
 */
export function SelectableTaskList(props: Omit<ComponentProps<typeof TaskList>, 'selection'>) {
  const toast = useToast();
  // 'left' puts the focus back on "Select tasks", whose place the toolbar had taken.
  const [mode, setMode] = useState<'off' | 'on' | 'left'>('off');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // Only what is listed counts: a filter or a change may have taken a chosen task away.
  const ids = props.tasks.map((task) => task.id).filter((id) => chosen.has(id));

  const leave = () => {
    setMode('left');
    setChosen(new Set());
  };

  const toggle = (id: string) =>
    setChosen((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const copy = async () => {
    setBusy(true);
    const result = await window.api.tasks.copyMarkdown({ ids });
    setBusy(false);
    if (!result.ok) return toast({ message: result.error.message, tone: 'error' });
    toast({ message: `${plural(ids.length, 'task')} copied as Markdown.` });
    leave();
  };

  if (mode !== 'on') {
    return (
      <>
        <div className="select-bar">
          <button
            type="button"
            className="btn btn--quiet btn--small"
            autoFocus={mode === 'left'}
            onClick={() => setMode('on')}
          >
            <ListChecks aria-hidden /> Select tasks
          </button>
        </div>
        <TaskList {...props} />
      </>
    );
  }

  return (
    <>
      <div className="select-bar select-bar--on" role="group" aria-label="Selected tasks">
        <span className="select-bar__count" aria-live="polite">
          {plural(ids.length, 'task')} selected
        </span>
        <button
          type="button"
          className="btn btn--small"
          autoFocus
          onClick={() => setChosen(new Set(props.tasks.map((task) => task.id)))}
        >
          Select all
        </button>
        <button
          type="button"
          className="btn btn--small"
          disabled={ids.length === 0}
          onClick={() => setChosen(new Set())}
        >
          Clear
        </button>
        <button
          type="button"
          className="btn btn--primary btn--small"
          disabled={ids.length === 0 || busy}
          onClick={() => void copy()}
        >
          <ClipboardCopy aria-hidden /> Copy as Markdown
        </button>
        <button type="button" className="btn btn--quiet btn--small" onClick={leave}>
          Cancel
        </button>
      </div>
      <TaskList {...props} selection={{ chosen, toggle }} />
    </>
  );
}
