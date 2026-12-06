import { useEffect } from 'react'
import { TOOL_SPECS } from '../webmcp'
import { useStore, type View } from '../store'
import { GeminiSetupGuide } from '../ai/geminiHelp'

/** Example prompts, grouped the way the tools are; a tool nobody wrote an example for still gets listed. */
interface Group {
  title: string
  tools: string[]
  prompts: string[]
}

const GROUPS: Group[] = [
  {
    title: 'The week',
    tools: ['get_items', 'add_items', 'complete_item', 'edit_item', 'move_item', 'delete_item'],
    prompts: [
      'What’s on my week?',
      'Add “call the dentist” to Tuesday, half an hour.',
      'Move the RFC draft to Thursday.',
      'Check off the stand-up notes.',
      'What’s still open on Friday, and how long will it take?',
      'Drop a calendar into the Trip page.',
      'Put “book the hotel” on the Trip page for October 20.',
    ],
  },
  {
    title: 'Goals',
    tools: ['get_goals', 'set_goal'],
    prompts: [
      'How is the week going against my goals?',
      'Add “write the conflict tests” under the sync goal.',
      'Put “outline the post” on Wednesday for the writing goal, one hour.',
      'Take the dentist off its goal.',
      'Which goals have nothing this week?',
    ],
  },
  {
    title: 'Boards',
    tools: ['set_card_field', 'add_column'],
    prompts: [
      'Add a card “hire a designer” to the board, in To do.',
      'Set the estimate on “build the prototype” to five days.',
      'Add a column called Blocked.',
    ],
  },
  {
    title: 'Journals',
    tools: ['add_journal_entry'],
    prompts: ['Start today’s gratitude entry.', 'Add “the rain finally stopped” to today’s journal.'],
  },
  {
    title: 'Social',
    tools: ['add_post', 'edit_post', 'confirm_posts', 'set_target'],
    prompts: [
      'What’s on the social calendar?',
      'Add an idea: a thread on React keys, for X.',
      'Pencil the WebMCP draft onto next Tuesday.',
      'Schedule the newsletter for Friday on Substack.',
      'Everything went out this week except Wednesday’s.',
      'That Tuesday draft did go out; mark it posted.',
      'Move Wednesday’s post to the next day with room.',
      'Aim for three X posts a week.',
    ],
  },
  {
    title: 'Timelines',
    tools: ['add_task', 'edit_task', 'delete_task'],
    prompts: ['Add “design review” to the Gantt from the 14th to the 18th.', 'Push the launch task out a week.'],
  },
  {
    title: 'Pages',
    tools: ['create_page', 'delete_page', 'open_view'],
    prompts: ['Make a page called Reading.', 'Open the Icebox.'],
  },
  {
    title: 'The Monday review',
    tools: ['get_review', 'finish_review', 'start_next_week'],
    prompts: ['How did last week go?', 'Finish the review.', 'Start next week early.'],
  },
  {
    title: 'Settings',
    tools: ['get_settings', 'set_appearance', 'set_preferences', 'open_settings'],
    prompts: ['What are my settings?', 'Switch to dark mode.', 'Make the accent amber.', 'Hide meeting times.', 'Show goals as dots.', 'Open calendar sync.'],
  },
]

/** Prompts that do more than one thing: a plan, not an edit. Each gets a line on what happens. */
interface Special extends Group {
  blurb: string
}

const SPECIAL: Special[] = [
  {
    title: 'Starving goals',
    blurb:
      'Adds up the estimates behind the to-dos you finished, goal by goal, and says where the time went, what wasn’t on any goal, and which goals got nothing planned at all, with when each was last touched. The Monday review says the same about last week.',
    tools: ['goal_balance', 'get_review'],
    prompts: [
      'Which goals got nothing this week?',
      'Where did my finished time go this week?',
      'How did last week split across my goals?',
    ],
  },
  {
    title: 'Plan a goal',
    blurb:
      'Reads one goal in full: what this week holds for it, what is waiting under it, what past weeks did for it, and how many free hours each weekday has. From that the agent proposes a few next actions with a day and an estimate, shows you the list, and adds them, linked to the goal, only once you say yes.',
    tools: ['goal_context', 'plan_goal'],
    prompts: [
      'What should I do for the migration this week?',
      'Suggest three next steps for hiring and put them on days with room.',
      'What’s next for the writing goal? Leave them under the goal for now.',
    ],
  },
  {
    title: 'Stale-item triage',
    blurb:
      'Lists the open to-dos that have rolled over week after week, longest first, with where each sits, its estimate and goal, and how much room today has. The agent then walks you through them one at a time: do it today, pick a day, park it in the Icebox, or drop it, and changes nothing until you answer.',
    tools: ['get_stale', 'move_item', 'complete_item', 'delete_item'],
    prompts: [
      'Walk me through the stuff I keep pushing.',
      'What have I carried for more than two weeks?',
      'Let’s clear the things I keep pushing, one at a time.',
    ],
  },
  {
    title: 'Brain dump',
    blurb:
      'Say a whole list in one breath. The agent gives each item a day, a page or Notes, an estimate or a goal where it can tell, and adds them all in one go. Anything you didn’t give a day lands on a random weekday still ahead this week, spread out so no one day gets the pile. If any item doesn’t make sense, nothing is added and it asks about that one.',
    tools: ['add_items'],
    prompts: [
      'Sort this into my week: dentist on Tuesday, call Sam, finish the deck by Thursday, book the flights, write up the retro.',
      'Put these in the Icebox: a dark mode for the widget, the onboarding rewrite, a pricing page.',
      'Add three things to Friday: clear the inbox, half an hour; expenses; plan next week.',
      'Brain dump, put them anywhere this week: renew the passport, email the landlord, outline the talk, fix the bike.',
    ],
  },
  {
    title: 'Routines',
    blurb:
      'A to-do that comes back on a schedule: every weekday, or the days you pick, the weekend counting as one. It carries an estimate that counts toward each day’s hours and a goal if it serves one. It lands on this week’s days at once and on every week after. Any day’s to-do can be turned into one from its handle menu (Repeat…), and stopping a routine keeps the copies you already ticked off.',
    tools: ['add_routine', 'edit_routine', 'remove_routine', 'get_routines'],
    prompts: [
      'Every weekday, twenty minutes of inbox.',
      'Make the stand-up notes repeat every weekday.',
      'Make the gym repeat on Monday, Wednesday and Friday.',
      'The inbox routine is thirty minutes now, and it’s for the hiring goal.',
      'Stop the inbox routine.',
    ],
  },
  {
    title: 'Meeting prep',
    blurb:
      'Gives each imported meeting a short “Prep: …” to-do with an estimate, on the day before or the same day, linked to the meeting’s goal if it has one. Meetings that already have prep or have passed are skipped. Only this week is on the board, so for next week ask again on Monday once its meetings are in.',
    tools: ['prep_meetings'],
    prompts: [
      'Make sure I have time to prep for my meetings this week, the day before.',
      'Add half an hour of prep for the roadmap review, same day.',
      'Prep for Thursday’s meetings.',
    ],
  },
  {
    title: 'Look back',
    blurb:
      'Searches this week, every archived week and the pages at once, by words, by goal, by done or open, and by date range, newest first. The top hit is the last time something was touched; a goal plus “done” plus a month is what you finished for it.',
    tools: ['search'],
    prompts: [
      'When did I last touch the migration?',
      'What did I finish for hiring in August?',
      'Find everything about the offsite.',
    ],
  },
  {
    title: 'Wrap up the day',
    blurb:
      'One call closes the day: it checks off what you say got done, moves the rest of the day’s open to-dos to tomorrow (or to Notes on a Friday), leaves meetings and repeating to-dos alone, and opens today’s journal entry with a line if you gave one. It reads the plan back first, and one “put that back” undoes all of it.',
    tools: ['close_day'],
    prompts: [
      'Wrap up my day: I did the deck and the dentist, the rest can go to tomorrow.',
      'Close out Friday and move what’s left to Notes.',
      'End the day and open my journal: “grateful for the quiet afternoon”.',
    ],
  },
  {
    title: 'Weekend head start',
    blurb:
      'On a Saturday or Sunday the week can be closed early instead of waiting for Monday: it goes to the archive, next week takes the board, and the review floats up with everything unfinished waiting in Notes, so the triage and the plan for next week happen over the weekend. The Start next week button on the week does the same thing, and either way one Undo puts the week back.',
    tools: ['start_next_week', 'get_review', 'finish_review'],
    prompts: [
      'It’s Sunday: start next week and walk me through what’s left.',
      'Close out the week now and show me what rolled over.',
      'Start next week early, then put the stale stuff on days with room.',
    ],
  },
  {
    title: 'Put that back',
    blurb:
      'Undoes the last change the agent made, whole: an add, a batch, a move, a plan. If you have changed things by hand since, it stops and asks, because undoing would take those changes too. Say it again to go back one more, or ask for the change to be redone.',
    tools: ['undo_last', 'redo_last'],
    prompts: ['No, put that back.', 'Undo what you just did.', 'Actually, do it again.'],
  },
  {
    title: 'Workback',
    blurb:
      'Plans a board backwards from a date onto a timeline. Every card becomes a task sized by its estimate in working days, placed so whatever it depends on finishes first, with the last tasks ending on the due date. Cards in a Done column are left out, and asking again for the same board rebuilds the page.',
    tools: ['create_workback'],
    prompts: [
      'Work back from October 15 for the board.',
      'The launch moved to November 1: work the board back again.',
      'Plan the hiring board back from the end of the quarter and call it “Hiring plan”.',
    ],
  },
  {
    title: 'Plan forward',
    blurb:
      'Plans a board forwards from a start date onto a timeline, today unless you say otherwise. The cards that wait for nothing start first, side by side; every other card starts the working day after the last thing it depends on ends. The reply names what to start with and the day it all finishes, and with a due date says whether the plan fits. Cards in a Done column are left out, and asking again for the same board rebuilds the page.',
    tools: ['plan_forward'],
    prompts: [
      'Plan the board forward from Monday. What should I start with?',
      'Start the launch board today. Does it fit before November 15?',
      'Plan the hiring board from October 20 and call it “Hiring plan”.',
    ],
  },
  {
    title: 'Kickoff',
    blurb:
      'Sets up a launch, a talk or any dated project in one go: a board of cards with estimates and what each waits for, a goal for the week’s items to point at, a timeline worked back from the day, and the campaign posts around it when you have a social media page. Give it the pieces of work, or take the starter set and edit. It describes everything first and makes nothing until you say yes; one undo takes it all back.',
    tools: ['kickoff'],
    prompts: [
      'Set up a launch for the WebMCP talk on November 12.',
      'Kick off the Q4 release for October 30, with posts on X and LinkedIn.',
      'Set up “Docs revamp” for November 20: outline 2d, draft 5d after outline, review 2d after draft, publish 1d after review.',
    ],
  },
  {
    title: 'Mine the week',
    blurb:
      'Reads what the planner already knows, the to-dos you finished this week and in the weeks before, your journal lines and the goals that moved, and proposes things to post about, weightiest first, each with a platform. The ones you pick are filed into Ideas on the social page with a note pointing back at where they came from.',
    tools: ['mine_ideas', 'add_post'],
    prompts: ['What could I post about?', 'Mine the last six weeks for post ideas.', 'File the first three, the merge one for Substack.'],
  },
  {
    title: 'Plan a campaign',
    blurb:
      'Lays the posts around a talk or a launch onto the social calendar: an announcement two weeks out, a teaser a week out, a post on the day, a recap two days after, and a write-up a week after on the newsletter. Each lands as a draft with a note on its role, on working days, and the plan is read back before anything is added.',
    tools: ['plan_campaign', 'edit_item', 'edit_post'],
    prompts: [
      'Plan posts around the WebMCP talk on October 12.',
      'Campaign for the launch on the 3rd, X and LinkedIn only, skip the teaser.',
      'Write the announcement for the talk, then mark it scheduled.',
    ],
  },
]

const SPEC = new Map(TOOL_SPECS.map((t) => [t.name, t]))

function Tools({ names }: { names: string[] }) {
  const present = names.filter((n) => SPEC.has(n))
  if (!present.length) return null
  return (
    <p className="guide-tools">
      {present.map((n, i) => (
        <span key={n}>
          {i > 0 && ', '}
          <code title={SPEC.get(n)!.description}>{n}</code>
        </span>
      ))}
    </p>
  )
}

function Prompts({ prompts }: { prompts: string[] }) {
  return (
    <ul className="guide-prompts">
      {prompts.map((p) => (
        <li key={p}>“{p}”</li>
      ))}
    </ul>
  )
}

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')

/** A page of its own, reached from Settings: how goals work, and what an agent can be asked for. */
export function GuideView() {
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const from: View = (view.name === 'guide' && view.from) || { name: 'week' }
  const dismiss = () => setView(from)

  // Escape closes the guide, unless something in front of it (a dialog, the settings drawer) wants the key.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || typing(e.target)) return
      if (document.querySelector('.modal-overlay, .settings-drawer, .palette')) return
      dismiss()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  const known = new Set([...GROUPS, ...SPECIAL].flatMap((g) => g.tools))
  const others = TOOL_SPECS.filter((t) => !known.has(t.name))

  return (
    <div className="view list-view guide">
      <header className="view-head">
        <div className="view-heading">
          <span className="eyebrow">Guide</span>
          <h1 className="view-title">How this works</h1>
          <p className="guide-sub">Goals, and what you can ask for.</p>
        </div>
        <div className="view-tools">
          <button className="more-btn guide-close" aria-label="Close the guide" title="Close (Esc)" onClick={dismiss}>
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
            </svg>
          </button>
        </div>
      </header>

      <nav className="guide-nav" aria-label="Sections">
        <a href="#guide-setup">Setting up the assistant</a>
        <a href="#guide-checkin">Daily check-in</a>
        <a href="#guide-goals">How goals work</a>
        <a href="#guide-prompts">Prompts available</a>
        <a href="#guide-special">Special prompts</a>
      </nav>

      <section id="guide-setup" className="day-card big-list guide-section">
        <h2 className="guide-h">Setting up the assistant</h2>
        <GeminiSetupGuide />
      </section>

      <section id="guide-checkin" className="day-card big-list guide-section">
        <h2 className="guide-h">Daily check-in</h2>
        <p>
          A few honest minutes at the end of the day. The same questions every evening, all on one page: what went
          well, what could have gone better, and what you want to do tomorrow. Writing the day down clears your
          head, looking back is how experience turns into learning, and deciding tomorrow tonight makes it far more
          likely to happen.
        </p>
        <ul className="guide-list">
          <li>
            <b>Start one.</b> In the sidebar, <b>New page</b> › <b>Daily check-in</b>, give it a name (for example
            “What did I do today”) and press Create. It comes with six questions.
          </li>
          <li>
            <b>Answer.</b> Type under each question. Everything saves as you type, nothing is required, and one
            line is plenty. Aim for five minutes.
          </li>
          <li>
            <b>Another day.</b> The ‹ › arrows beside the date move between days, so a missed evening can be
            filled in the next morning. Click any dot in the streak to jump to that day.
          </li>
          <li>
            <b>Streak.</b> The number counts days in a row with a check-in; the dots show the last four weeks.
            Today still to come doesn’t break it, and a missed day just starts a new run.
          </li>
          <li>
            <b>Tomorrow, onto the week.</b> Under “What do I want to do tomorrow?”, write one thing per line
            (<kbd>-</kbd>, <kbd>•</kbd> or <kbd>1.</kbd> are fine). <b>Add to Thursday</b> (or whichever day is
            next) turns each line into a to-do on that card. On a Sunday they go to Notes, where next week picks
            them up. Undo takes them back.
          </li>
          <li>
            <b>Your own questions.</b> <b>Edit questions</b> lets you rename, add or remove them. Removing a
            question keeps the answers you already gave; they just stop showing.
          </li>
          <li>
            <b>Looking back.</b> Past check-ins are listed under the form, newest first, with only the questions
            you answered. Click a date to open that day.
          </li>
          <li>
            <b>Keep it kind.</b> Write facts, not verdicts: “skipped the gym after a late meeting”, not “I’m lazy”.
            Turn “could have done better” into a next step.
          </li>
          <li>
            <b>Everywhere.</b> Check-ins sync like the rest of the planner when you’re signed in, and two devices
            writing the same day end up in one check-in.
          </li>
        </ul>
      </section>

      <section id="guide-goals" className="day-card big-list guide-section">
        <h2 className="guide-h">How goals work</h2>
        <p>
          Goals are optional. Most items never need one, and a week with nothing on a goal looks exactly as it
          always has.
        </p>
        <ul className="guide-list">
          <li>
            <b>Pick a goals page.</b> Open any page and press <b>Use for goals</b> in its header. Its Goal blocks
            become goals; headings, bullets and notes stay alongside them. Mark as many pages as you like, and
            the goals on all of them can be linked to. A page that holds a Goal block is a goals page on its
            own, marked or not, so a link to a goal never goes quiet; <b>Stop using for goals</b> turns a page
            with no goals left on it back into an ordinary one.
          </li>
          <li>
            <b>Make a goal.</b> Type <kbd>/goal</kbd> on that page, or pick Goal from the toolbar’s style menu. A
            goal shows a colour dot (the handle menu’s Colour row changes it), a readout of this week’s time and
            items, this week’s items with their day, and its own list underneath.
          </li>
          <li>
            <b>A goal’s own list.</b> “Add under this goal” keeps the item on the goals page, linked to the goal.
            Nothing reaches the week on its own: drag it to a day, use the handle’s Move to, or ask for it. It
            keeps its link when it moves.
          </li>
          <li>
            <b>Link anything.</b> Type <kbd>#</kbd> in any item and start the goal’s name; Enter links it and
            removes what you typed. The handle menu has a Goal section with No goal, and clicking a label opens
            that same menu.
          </li>
          <li>
            <b>Labels.</b> Settings › Goal labels: Tag, Plain, Dot, or None to keep the links without showing them.
            Unlinked items look the same whichever you pick.
          </li>
          <li>
            <b>What counts.</b> Readouts count items on Monday to Friday and the weekend. Notes is the unplanned
            pile, so it stays out. Links survive the Monday rollover and sync like everything else.
          </li>
        </ul>
      </section>

      <section id="guide-prompts" className="day-card big-list guide-section">
        <h2 className="guide-h">Prompts available</h2>
        <p>
          These work through an agent that can see the page: a browser’s built-in assistant or an extension that
          speaks WebMCP, typed or by voice. The planner describes its tools to the agent; the agent does the
          asking. Say things the way you would to a person, and name items and pages the way you call them.
        </p>
        <div className="guide-groups">
          {GROUPS.map((g) => (
            <div key={g.title} className="guide-group">
              <h3>{g.title}</h3>
              <Prompts prompts={g.prompts} />
              <Tools names={g.tools} />
            </div>
          ))}
          {others.length > 0 && (
            <div className="guide-group">
              <h3>Also</h3>
              <ul className="guide-prompts plain">
                {others.map((t) => (
                  <li key={t.name}>{t.description}</li>
                ))}
              </ul>
              <Tools names={others.map((t) => t.name)} />
            </div>
          )}
        </div>
      </section>

      <section id="guide-special" className="day-card big-list guide-section">
        <h2 className="guide-h">Special prompts</h2>
        <p>Asks that make a plan rather than a single change. Each says what it will do before you use it.</p>
        <div className="guide-specials">
          {SPECIAL.map((s) => (
            <div key={s.title} className="guide-group guide-special">
              <h3>{s.title}</h3>
              <p className="guide-blurb">{s.blurb}</p>
              <Prompts prompts={s.prompts} />
              <Tools names={s.tools} />
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
