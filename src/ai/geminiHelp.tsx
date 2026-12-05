import './geminiHelp.css'

/**
 * How to get a free Gemini key, written once and shown in three places: the Voice & chat settings,
 * the empty assistant panel (via a link to those settings), and the How this works guide.
 */

const KEY_URL = 'https://aistudio.google.com/apikey'
const TERMS_URL = 'https://ai.google.dev/gemini-api/terms'

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const

/** The four steps, and the two things to know before using a free key. */
export function GeminiKeySteps() {
  return (
    <div className="gemini-help-body">
      <ol className="gemini-steps">
        <li>
          Open{' '}
          <a href={KEY_URL} {...ext}>
            Google AI Studio
          </a>{' '}
          and sign in with any Google account.
        </li>
        <li>
          Click <b>Create API key</b>. If it asks for a project, pick one or let it create one.
        </li>
        <li>Copy the key.</li>
        <li>
          Paste it into <b>Gemini API key</b> under Voice &amp; chat and click <b>Save key</b>.
        </li>
      </ol>
      <p>
        <b>Free:</b> no card needed. There are daily limits; if you hit one, try again later.
      </p>
      <p>
        <b>Privacy:</b> on the free tier, Google may use what you send to improve its products, and people may review it. Leave
        out anything you wouldn’t want read. See{' '}
        <a href={TERMS_URL} {...ext}>
          Google’s terms
        </a>
        . Your key itself stays in this browser and is never synced.
      </p>
    </div>
  )
}

/** The fuller guide section: what you need, the steps, and what the common errors mean. */
export function GeminiSetupGuide() {
  return (
    <>
      <p>
        The assistant needs an AI model to think with. The simplest is Google’s Gemini, which is free with a Google account and
        takes about two minutes to set up.
      </p>
      <GeminiKeySteps />
      <h3 className="gemini-help-h">If something goes wrong</h3>
      <ul className="guide-list">
        <li>
          <b>“Not set up”</b> at the top of the assistant: no key is saved yet. Open Voice &amp; chat and paste one.
        </li>
        <li>
          <b>“Connection problem”</b>, or an error mentioning <b>400</b> or an invalid key: the key was probably copied with a
          piece missing. Create a new one and paste it again.
        </li>
        <li>
          An error mentioning <b>429</b>: you’ve reached the free limit for now. Wait a while, or try again tomorrow.
        </li>
        <li>
          <b>“Model no longer available”</b>: Google retired the model this app asks for. The app needs an update; nothing is
          wrong with your key.
        </li>
      </ul>
      <h3 className="gemini-help-h">Using another provider</h3>
      <p>
        Under Voice &amp; chat, <b>Chat engine › Custom</b> takes any OpenAI-compatible endpoint, such as Azure AI Foundry, for
        typed chat. Voice always uses Gemini.
      </p>
    </>
  )
}
