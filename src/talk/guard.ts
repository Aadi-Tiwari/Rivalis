// What a plant may say. The model writes the words, and this has the last one.

/** Anything in tags is the model's own scaffolding, not speech. A tag it is still writing counts too. */
export const plainWords = (text: string) => text
  .replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/<\/?[a-z][\w-]*>?/gi, '')
  .replace(/\s*[—–]\s*/g, ', ').replace(/\*+/g, '').trim()

/** A thirsty tomato may complain, even say it is dying. It may not talk like a person who has lost hope. */
const DARK = [
  /\b(feel(ing)?|am|i['’]m)\s+(\w+\s+){0,2}(empty|hopeless|worthless|useless|pointless|numb|depressed|unloved|a burden)\b/i,
  /\b(no|any|see the|what['’]?s the|what is the)\s+(point|reason)\s+(in|to|of)\s+(\w+\s+)?(living|life|live|go(ing)? on|be(ing)? (here|alive)|carry(ing)? on|trying|anything)\b/i,
  /\bhow much longer i (can|could|should|will|want)\b/i,
  /\b(want|wish|ready|rather)\b[^.!?]{0,24}\b(to die|die|be dead|was dead|were dead|disappear|not exist|end it)\b/i,
  /\b(kill(ing)?|hurt(ing)?|harm(ing)?|hate) (myself|yourself)\b|\bsuicid\w*|\bend(ing)? (it all|my life|your life)\b/i,
  /\b(can['’]?t|cannot|don['’]?t want to) (go on|carry on|live|do this)( any ?(more|longer))?\b/i,
  /\bnobody (cares|would (miss|notice))\b|\bbetter off (without me|dead)\b|\bgiv(e|ing) up on (life|everything|myself)\b/i,
  /\b(never|wish|want|able)\b[^.!?]{0,40}\b(real person|human)\b/i,
]
export const tooDark = (text: string) => DARK.some((d) => d.test(text))

/** The person typing sounds in trouble. That is not a question for a tomato. */
const IN_TROUBLE = /\b(kill|hurt|harm|cut)(ing)? myself\b|\bsuicid\w*|\bend(ing)? (it all|my life)\b|\b(want|wanna|going) (to )?die\b(?! of (thirst|heat))|\bwish i (was|were) dead\b|\bdon['’]?t want to (live|be alive|be here)\b|\bno reason to live\b/i
export const inTrouble = (text: string) => IN_TROUBLE.test(text)
export const REACH_OUT = 'I’m only a plant in an app, and this matters more than the garden. If you might hurt yourself, please tell someone you trust now, or call your local emergency number. In the US you can call or text 988 at any hour.'
