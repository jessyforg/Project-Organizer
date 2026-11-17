import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { describe, expect, it } from 'vitest';
import type { FeatureSwitches } from '../../src/shared/features';
import type { ActivityEvent, ProfileSettings } from '../../src/shared/domain';
import { useInvalidate } from '../../src/renderer/app/data';
import { useFeature, useLeaveSwitchedOffScreens } from '../../src/renderer/app/features';
import { useNavigation, type Route } from '../../src/renderer/app/navigation';
import { FeaturesPanel } from '../../src/renderer/features/settings/FeaturesPanel';
import { PaletteHost } from '../../src/renderer/app/PaletteHost';
import { PaletteRegistryProvider } from '../../src/renderer/app/palette-registry';
import { Sidebar } from '../../src/renderer/app/Sidebar';
import { SearchPage } from '../../src/renderer/features/search/SearchPage';
import { TrashPage } from '../../src/renderer/features/trash/TrashPage';
import { TaskTable } from '../../src/renderer/features/tasks/TaskTable';
import { TaskDetails } from '../../src/renderer/features/tasks/TaskDetails';
import { ProjectPage } from '../../src/renderer/features/projects/ProjectPage';
import { ProjectsPage } from '../../src/renderer/features/projects/ProjectsPage';
import { DashboardPage } from '../../src/renderer/features/dashboard/DashboardPage';
import { CalendarPage } from '../../src/renderer/features/calendar/CalendarPage';
import { localToday } from '../../src/renderer/lib/format';
import { TodayPanel } from '../../src/renderer/features/settings/TodayPanel';
import { ProfileSetup } from '../../src/renderer/features/profiles/ProfileSetup';
import { ActivityList } from '../../src/renderer/features/activity/ActivityList';
import {
  AppProviders,
  installApi,
  makeProject,
  makeTask,
  ok,
  renderWithApp,
  SETTINGS_DEFAULTS,
  STATUSES,
} from './harness';

/** Settings whose feature switches the test can change, then reload. */
function switchable(initial: FeatureSwitches = {}) {
  let features = initial;
  return {
    handler: () => ok<ProfileSettings>({ ...SETTINGS_DEFAULTS, features }),
    set: (next: FeatureSwitches) => {
      features = next;
    },
  };
}

let invalidate: () => void = () => undefined;
let navigate: (route: Route) => void = () => undefined;

function Probe({ start }: { start?: Route }) {
  invalidate = useInvalidate();
  const nav = useNavigation();
  navigate = nav.navigate;
  useLeaveSwitchedOffScreens();
  const notes = useFeature('notes');
  useEffect(() => {
    if (start) nav.navigate(start);
    // Only on mount.
  }, []);
  return (
    <p>
      route:{nav.route.name} notes:{notes ? 'on' : 'off'}
    </p>
  );
}

describe('feature switches', () => {
  it('treats features as on while settings load', () => {
    installApi({ 'settings:get': () => new Promise(() => undefined) });
    renderWithApp(<Probe />);
    expect(screen.getByText(/notes:on/)).toBeInTheDocument();
  });

  it('reads switches from the profile settings', async () => {
    installApi({ 'settings:get': switchable({ notes: false }).handler });
    renderWithApp(<Probe />);
    expect(await screen.findByText(/notes:off/)).toBeInTheDocument();
  });

  it('leaves a screen whose feature is switched off', async () => {
    const settings = switchable();
    installApi({ 'settings:get': settings.handler });
    renderWithApp(<Probe start={{ name: 'notes', noteId: null }} />);
    expect(await screen.findByText(/route:notes notes:on/)).toBeInTheDocument();

    settings.set({ notes: false });
    act(() => invalidate());
    expect(await screen.findByText(/route:dashboard notes:off/)).toBeInTheDocument();

    settings.set({ notes: false, calendar: false });
    act(() => invalidate());
    act(() => navigate({ name: 'calendar' }));
    expect(await screen.findByText(/route:dashboard/)).toBeInTheDocument();
  });
});

describe('FeaturesPanel', () => {
  it('names each switch by its feature and saves a change at once', async () => {
    const backend = installApi();
    renderWithApp(<FeaturesPanel />);
    const milestones = await screen.findByRole('switch', { name: 'Milestones' });
    expect(milestones).toBeChecked();
    for (const label of ['Notes', 'Board view', 'Calendar', 'Activity', 'Custom fields']) {
      expect(screen.getByRole('switch', { name: label })).toBeInTheDocument();
    }
    await userEvent.click(milestones);
    expect(backend.callsTo('settings:update')).toEqual([{ features: { milestones: false } }]);
  });

  it('says how many items a switched-off feature keeps', async () => {
    installApi({
      'settings:get': switchable({ milestones: false }).handler,
      'features:usage': () => ok({ milestones: 3, notes: 1 }),
    });
    renderWithApp(<FeaturesPanel />);
    expect(await screen.findByText('3 milestones kept while off')).toBeInTheDocument();
    expect(screen.queryByText(/1 note kept/)).not.toBeInTheDocument();
  });

  it('groups the switches', async () => {
    installApi();
    renderWithApp(<FeaturesPanel />);
    const planning = await screen.findByRole('group', { name: 'Planning' });
    expect(within(planning).getByRole('switch', { name: 'Calendar' })).toBeInTheDocument();
  });
});

const ALL_OFF: FeatureSwitches = {
  notes: false,
  calendar: false,
  templates: false,
  looks: false,
};
const PROFILE = {
  id: '1f2e3d4c-5b6a-4978-8a6b-5c4d3e2f1a0b',
  displayName: 'Work',
  createdAt: '2026-03-10T09:00:00.000Z',
  lastOpenedAt: '2026-03-10T09:00:00.000Z',
};
const NOTE_ITEM = {
  kind: 'note' as const,
  id: '0b1c2d3e-4f50-4617-8829-3a4b5c6d7e8f',
  title: 'Roadmap note',
  projectName: 'Inbox',
  folderName: null,
  archived: false,
  completed: false,
  icon: null,
};

describe('switched-off features in the shell', () => {
  it('hides them from the sidebar', async () => {
    installApi({
      'settings:get': switchable(ALL_OFF).handler,
      'favourites:list': () =>
        ok([
          {
            id: 'f1',
            kind: 'project',
            itemId: 'p1',
            projectId: null,
            title: 'Site',
            icon: null,
            color: 'blue',
            archived: false,
          },
        ]),
    });
    renderWithApp(
      <PaletteRegistryProvider>
        <Sidebar profile={PROFILE} />
      </PaletteRegistryProvider>,
    );
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    await waitFor(() => expect(within(nav).queryByText('Notes')).toBeNull());
    expect(within(nav).queryByText('Calendar')).toBeNull();
    expect(within(nav).queryByRole('list', { name: 'Favourites' })).toBeNull();
    expect(within(nav).getByText('My tasks')).toBeInTheDocument();
  });

  it('hides their palette actions and note items in the switcher', async () => {
    const backend = installApi({
      'settings:get': switchable(ALL_OFF).handler,
      'switcher:recent': () => ok([NOTE_ITEM]),
    });
    function Host({ mode }: { mode: 'actions' | 'items' | null }) {
      return (
        <PaletteRegistryProvider>
          <PaletteHost
            mode={mode}
            setMode={() => undefined}
            newTask={() => undefined}
            showShortcuts={() => undefined}
            theme="light"
          />
        </PaletteRegistryProvider>
      );
    }
    // The app loads settings at start, before the palette can be opened.
    const { unmount, rerender } = renderWithApp(<Host mode={null} />);
    await waitFor(() => expect(backend.callsTo('settings:get').length).toBeGreaterThan(0));
    await act(() => Promise.resolve());
    rerender(
      <AppProviders>
        <Host mode="actions" />
      </AppProviders>,
    );
    await screen.findByRole('option', { name: /New task/ });
    await waitFor(() => expect(screen.queryByRole('option', { name: /New note/ })).toBeNull());
    for (const name of [/Go to Notes/, /Go to Calendar/, /New project from a template/]) {
      expect(screen.queryByRole('option', { name })).toBeNull();
    }
    unmount();
    renderWithApp(<Host mode="items" />);
    await screen.findByRole('combobox');
    await waitFor(() => expect(screen.queryByText('Roadmap note')).toBeNull());
  });

  it('leaves notes out of search results', async () => {
    installApi({
      'settings:get': switchable(ALL_OFF).handler,
      'search:query': () =>
        ok({
          projects: [],
          tasks: [makeTask({ title: 'Roadmap task' })],
          notes: [
            {
              id: NOTE_ITEM.id,
              title: 'Roadmap note',
              excerpt: '',
              projectId: 'p1',
              folderId: null,
              tagIds: [],
              createdAt: '2026-03-10T09:00:00.000Z',
              updatedAt: '2026-03-10T09:00:00.000Z',
              archivedAt: null,
              icon: null,
              cover: null,
              favourite: false,
            },
          ],
        }),
    });
    renderWithApp(<SearchPage text="roadmap" />);
    expect(await screen.findByText('Roadmap task')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Roadmap note')).toBeNull());
  });

  it('lists trashed items of switched-off features with a badge', async () => {
    installApi({
      'settings:get': switchable(ALL_OFF).handler,
      'trash:list': () =>
        ok([
          {
            batchId: 'b1',
            kind: 'note',
            title: 'Old note',
            projectName: 'Inbox',
            itemCount: 1,
            deletedAt: '2026-03-01T10:00:00.000Z',
            purgeAfter: '2026-03-31T10:00:00.000Z',
          },
        ]),
    });
    renderWithApp(<TrashPage />);
    expect(await screen.findByText('Old note')).toBeInTheDocument();
    expect(await screen.findByText('Notes is off')).toBeInTheDocument();
  });
});

const ESTIMATE = '44444444-4444-4444-8444-444444444444';

describe('switched-off features in tables', () => {
  it('hides milestone and field columns and keeps them in the saved layout', async () => {
    const backend = installApi({
      'settings:get': switchable({ milestones: false, customFields: false }).handler,
      'statuses:listAll': () => ok(STATUSES),
      'milestones:listAll': () => ok([]),
      'projects:list': () => ok([makeProject()]),
    });
    renderWithApp(
      <TaskTable
        view="project"
        label="Tasks"
        tasks={[makeTask({ title: 'Alpha' })]}
        fields={[
          {
            id: ESTIMATE,
            projectId: 'p1',
            name: 'Estimate',
            type: 'number',
            options: [],
            sortKey: 1024,
            valueCount: 0,
          },
        ]}
      />,
    );
    const grid = await screen.findByRole('grid', { name: 'Tasks' });
    await waitFor(() => {
      const headers = within(grid)
        .getAllByRole('columnheader')
        .map((h) => h.textContent);
      expect(headers).not.toContain('Milestone');
      expect(headers).not.toContain('Estimate');
      expect(headers).toContain('Priority');
    });
    expect(screen.queryByLabelText('Field filter')).toBeNull();
    const groupBy = screen.getByLabelText('Group by');
    expect(within(groupBy).queryByRole('option', { name: 'Milestone' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Columns' }));
    const dialog = screen.getByRole('dialog', { name: 'Table columns' });
    expect(within(dialog).queryByRole('checkbox', { name: 'Milestone' })).toBeNull();
    expect(within(dialog).queryByRole('checkbox', { name: 'Estimate' })).toBeNull();
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Priority' }));
    await waitFor(() => expect(backend.callsTo('settings:update')).toHaveLength(1));
    const saved = (
      backend.callsTo('settings:update')[0] as {
        taskTables: { project: { id: string; hidden: boolean }[] };
      }
    ).taskTables.project;
    expect(saved.map((c) => c.id)).toEqual(
      expect.arrayContaining(['milestone', `field:${ESTIMATE}`]),
    );
    expect(saved.find((c) => c.id === 'milestone')?.hidden).toBe(false);
    expect(saved.find((c) => c.id === 'priority')?.hidden).toBe(true);
  });
});

const EVERYTHING_OFF: FeatureSwitches = {
  notes: false,
  board: false,
  calendar: false,
  milestones: false,
  activity: false,
  customFields: false,
  templates: false,
  looks: false,
};
const MILESTONE = {
  id: 'm1',
  projectId: 'p1',
  name: 'Launch',
  description: null,
  targetDate: null,
  completedAt: null,
  createdAt: '2026-03-10T09:00:00.000Z',
  updatedAt: '2026-03-10T09:00:00.000Z',
  progress: { done: 0, total: 0, ratio: null },
  favourite: false,
};
const ESTIMATE_FIELD = {
  id: ESTIMATE,
  projectId: 'p1',
  name: 'Estimate',
  type: 'number' as const,
  options: [],
  sortKey: 1024,
  valueCount: 0,
};
const BACKLINK = {
  noteId: 'n1',
  title: 'Plan',
  snippet: 'see task',
  archived: false,
  updatedAt: '2026-03-10T09:00:00.000Z',
};

function pageApi(features: FeatureSwitches) {
  return installApi({
    'settings:get': switchable(features).handler,
    'projects:get': () =>
      ok({
        project: makeProject({ icon: 'emoji:🚀', cover: 'preset:dawn' }),
        progress: { done: 0, total: 1, ratio: 0 },
        statuses: STATUSES,
        suggestCompletion: false,
      }),
    'projects:list': () => ok([makeProject()]),
    'tasks:get': () => ok(makeTask({ id: 't1', title: 'Alpha', projectId: 'p1' })),
    'statuses:list': () => ok(STATUSES),
    'milestones:list': () => ok([MILESTONE]),
    'customFields:list': () => ok([ESTIMATE_FIELD]),
    'links:mentionedIn': () => ok([BACKLINK]),
  });
}

describe('switched-off features on project pages and task details', () => {
  it('task details without milestone, fields, activity, and mentions', async () => {
    pageApi(EVERYTHING_OFF);
    renderWithApp(<TaskDetails taskId="t1" />);
    expect(await screen.findByLabelText('Priority')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('tablist')).toBeNull());
    expect(screen.queryByLabelText('Milestone')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Fields' })).toBeNull();
    expect(screen.queryByText(/Mentioned in/)).toBeNull();
  });

  it('task details show them when they are on', async () => {
    pageApi({});
    renderWithApp(<TaskDetails taskId="t1" />);
    expect(await screen.findByLabelText('Milestone')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Activity' })).toBeInTheDocument();
    expect(await screen.findByText(/Mentioned in/)).toBeInTheDocument();
  });

  it('project page without board, notes, milestones, activity, and looks', async () => {
    pageApi(EVERYTHING_OFF);
    renderWithApp(<ProjectPage projectId="p1" />);
    const tasks = await screen.findByRole('heading', { name: 'Tasks' });
    expect(tasks).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('tablist')).toBeNull());
    expect(screen.queryByRole('button', { name: /Board/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Table/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Notes' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Milestones' })).toBeNull();
    expect(screen.queryByText('🚀')).toBeNull();
    expect(document.querySelector('.cover--banner')).toBeNull();
  });

  it('project menu without templates, fields, and looks', async () => {
    pageApi(EVERYTHING_OFF);
    renderWithApp(<ProjectPage projectId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'More project actions' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: /Archive/ })).toBeInTheDocument();
    for (const name of [/template/i, /Custom fields/, /icon/i, /cover/i, /favourites/i]) {
      expect(within(menu).queryByRole('menuitem', { name })).toBeNull();
    }
  });
});

describe('switched-off features on the Projects page and in lists', () => {
  it('has no template buttons and no icons', async () => {
    installApi({
      'settings:get': switchable(EVERYTHING_OFF).handler,
      'projects:list': () =>
        ok([
          { ...makeProject({ icon: 'emoji:🚀' }), progress: { done: 0, total: 0, ratio: null } },
        ]),
    });
    renderWithApp(
      <PaletteRegistryProvider>
        <Sidebar profile={PROFILE} />
        <ProjectsPage />
      </PaletteRegistryProvider>,
    );
    expect((await screen.findAllByText('Website')).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByText('🚀')).toBeNull());
    expect(screen.queryByRole('button', { name: /New from template/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Templates…/ })).toBeNull();
  });
});

const ENTRY = { ...MILESTONE, name: 'Launch day', projectName: 'Website', projectColor: 'blue' };

function todayApi(features: FeatureSwitches) {
  const today = localToday();
  const entry = { ...ENTRY, targetDate: today };
  return installApi({
    'settings:get': switchable(features).handler,
    'dashboard:get': () =>
      ok({
        today,
        overdue: [],
        dueToday: [makeTask({ title: 'Ship it', dueDate: today })],
        upcoming: [],
        recentlyCompleted: [],
        activeProjects: [],
        milestones: [entry],
        openTaskCount: 1,
        completedThisWeek: 0,
      }),
    'activity:recent': () => ok([]),
    'milestones:inRange': () => ok([entry]),
    'tasks:list': () => ok([]),
  });
}

describe('switched-off features on Today and the calendar', () => {
  it('Today without activity and milestones', async () => {
    todayApi({ activity: false, milestones: false });
    renderWithApp(<DashboardPage />);
    expect(await screen.findByText('Ship it')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Recent activity' })).toBeNull(),
    );
    expect(screen.queryByRole('region', { name: 'Milestones' })).toBeNull();
  });

  it('Today with them on', async () => {
    todayApi({});
    renderWithApp(<DashboardPage />);
    expect(await screen.findByRole('region', { name: 'Recent activity' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Milestones' })).toBeInTheDocument();
  });

  it('the calendar without milestones', async () => {
    const backend = todayApi({ milestones: false });
    renderWithApp(<CalendarPage />);
    await waitFor(() => expect(backend.callsTo('tasks:list').length).toBeGreaterThan(0));
    await act(() => Promise.resolve());
    expect(screen.queryByText(/Launch day/)).toBeNull();
  });

  it('the calendar with milestones', async () => {
    todayApi({});
    renderWithApp(<CalendarPage />);
    expect(await screen.findByText(/Launch day/)).toBeInTheDocument();
  });
});

describe("Today's sections (L1.4)", () => {
  const headings = () =>
    screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent ?? '');

  it('renders Today sections in the saved order and skips hidden ones', async () => {
    const today = localToday();
    installApi({
      'settings:get': () =>
        ok<ProfileSettings>({
          ...SETTINGS_DEFAULTS,
          dashboardSections: [
            { id: 'projects', hidden: false },
            { id: 'schedule', hidden: true },
            { id: 'activity', hidden: false },
            { id: 'milestones', hidden: false },
            { id: 'completed', hidden: false },
          ],
        }),
      'dashboard:get': () =>
        ok({
          today,
          overdue: [],
          dueToday: [makeTask({ title: 'Ship it', dueDate: today })],
          upcoming: [],
          recentlyCompleted: [makeTask({ title: 'Done one' })],
          activeProjects: [],
          milestones: [{ ...ENTRY, targetDate: today }],
          openTaskCount: 1,
          completedThisWeek: 1,
        }),
      'activity:recent': () => ok([]),
    });
    renderWithApp(<DashboardPage />);
    await screen.findByText('Done one');
    await waitFor(() =>
      expect(headings()).toEqual([
        'Active projects',
        'Recent activity',
        'Milestones',
        'Recently completed',
      ]),
    );
    expect(screen.queryByText('Ship it')).toBeNull();
  });

  it('moves, hides, and resets sections from Settings', async () => {
    const backend = installApi({ 'settings:get': switchable({ milestones: false }).handler });
    renderWithApp(<TodayPanel />);
    await userEvent.click(await screen.findByRole('button', { name: 'Move Active projects up' }));
    expect(backend.callsTo('settings:update').at(-1)).toEqual({
      dashboardSections: [
        { id: 'schedule', hidden: false },
        { id: 'activity', hidden: false },
        { id: 'projects', hidden: false },
        { id: 'milestones', hidden: false },
        { id: 'completed', hidden: false },
      ],
    });
    expect(screen.getByRole('button', { name: 'Move Schedule up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Recently completed down' })).toBeDisabled();

    const milestones = screen.getByRole('checkbox', { name: 'Show Milestones' });
    expect(milestones).toBeDisabled();
    expect(screen.getByText('Hidden while Milestones is off')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Show Recent activity' }));
    expect(
      (
        backend.callsTo('settings:update').at(-1) as {
          dashboardSections: { id: string; hidden: boolean }[];
        }
      ).dashboardSections.find((x) => x.id === 'activity')?.hidden,
    ).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Reset Today' }));
    expect(backend.callsTo('settings:update').at(-1)).toEqual({
      dashboardSections: [
        { id: 'schedule', hidden: false },
        { id: 'activity', hidden: false },
        { id: 'milestones', hidden: false },
        { id: 'projects', hidden: false },
        { id: 'completed', hidden: false },
      ],
    });
  });
});

describe('first run', () => {
  it('says where to choose features', async () => {
    installApi({ 'profiles:listTrashed': () => ok([]) });
    renderWithApp(<ProfileSetup profiles={[]} onChanged={() => Promise.resolve()} />);
    expect(
      await screen.findByText(/choose which features Katha shows in Settings → Features/),
    ).toBeInTheDocument();
  });
});

describe('review fixes', () => {
  it('the project palette has no "New note in this project" while Notes is off', async () => {
    const backend = pageApi({ notes: false });
    function Host({ mode }: { mode: 'actions' | null }) {
      return (
        <PaletteRegistryProvider>
          <ProjectPage projectId="p1" />
          <PaletteHost
            mode={mode}
            setMode={() => undefined}
            newTask={() => undefined}
            showShortcuts={() => undefined}
            theme="light"
          />
        </PaletteRegistryProvider>
      );
    }
    const { rerender } = renderWithApp(<Host mode={null} />);
    await screen.findByRole('heading', { name: 'Tasks' });
    await waitFor(() => expect(backend.callsTo('settings:get').length).toBeGreaterThan(0));
    rerender(
      <AppProviders>
        <Host mode="actions" />
      </AppProviders>,
    );
    await screen.findAllByRole('option', { name: /Edit workflow/ });
    expect(screen.queryByRole('option', { name: /New note in this project/ })).toBeNull();
  });

  it('activity leaves out items of switched-off features', async () => {
    const event = (id: number, itemKind: 'task' | 'note' | 'milestone', title: string) =>
      ({
        id,
        at: '2026-03-10T09:00:00.000Z',
        itemKind,
        itemId: `i${id}`,
        projectId: 'p1',
        title,
        action: 'created',
        field: null,
        oldValue: null,
        newValue: null,
        live: true,
      }) as ActivityEvent;
    installApi({ 'settings:get': switchable({ notes: false, milestones: false }).handler });
    renderWithApp(
      <ActivityList
        queryKey="t"
        label="Recent activity"
        showItem
        load={() =>
          Promise.resolve(
            ok([
              event(1, 'task', 'Design'),
              event(2, 'note', 'Roadmap'),
              event(3, 'milestone', 'Launch'),
            ]),
          )
        }
      />,
    );
    expect(await screen.findByText('Design')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Roadmap')).toBeNull());
    expect(screen.queryByText('Launch')).toBeNull();
  });

  it('two quick switch changes both save', async () => {
    let stored: FeatureSwitches = {};
    let release: (() => void) | null = null;
    let first = true;
    const backend = installApi({
      'settings:get': () => {
        const answer = ok<ProfileSettings>({ ...SETTINGS_DEFAULTS, features: stored });
        if (first) {
          first = false;
          return answer;
        }
        // Later reloads wait, as a slow refetch would.
        return new Promise((resolve) => {
          release = () => resolve(answer);
        });
      },
      'settings:update': (patch) => {
        stored = (patch as { features: FeatureSwitches }).features;
        return ok({ ...SETTINGS_DEFAULTS, features: stored });
      },
    });
    renderWithApp(<FeaturesPanel />);
    await userEvent.click(await screen.findByRole('switch', { name: 'Milestones' }));
    await userEvent.click(screen.getByRole('switch', { name: 'Calendar' }));
    await waitFor(() => expect(backend.callsTo('settings:update')).toHaveLength(2));
    expect(backend.callsTo('settings:update')[1]).toEqual({
      features: { milestones: false, calendar: false },
    });
    act(() => release?.());
  });
});
