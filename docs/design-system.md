# Mapper design system

## First use

Show a single workspace with a goal selector, an editable prompt, and one primary action. Example chips populate the prompt without submitting. All templates opens a chooser that runs a sample immediately on selection. Guide me asks for a trigger, an action and an outcome, then returns the draft for review. A specific hint replaces the general prompt as people type. This follows [NN/g’s research on contextual help](https://www.nngroup.com/articles/onboarding-tutorials/).

## Reading and acting

Show the assessment and one active step. On wide screens the step list runs above it. At 850px and below, Choose a step opens the same list on demand. Use real examples, mark suggestions as optional and never present a link generated from user text as an official source. External links must be fixed first-party URLs. Switch ideas, build details and evidence in place. Open the floating composer with Refine or the slash key. Keep the trigger in the header on narrow screens to avoid obscuring the example table. Escape keeps an unsent draft. History opens inline and preserves each version’s checklist. Keep exports in a dialog per [progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/).

## Visual language

Use the shared application tokens and controls in `app/route.css`. The page is charcoal, the list is recessed and the active step sits on a raised cool-gray surface. Apricot marks the primary action and selection. Mint and a checkmark indicate completion. Text and shapes must still be readable without color. See [Spectrum color roles](https://spectrum.adobe.com/page/color-system/).

Use self-hosted Newsreader for screen and panel titles. DM Sans handles all working text, with 13px labels, 14px controls, 15–18px text and 23–30px active tasks. Use the same spacing rhythm and restrained weight changes across surfaces, informed by [Radix typography](https://www.radix-ui.com/themes/docs/theme/typography). Use [Lucide](https://lucide.dev/) at 18px and 1.75 stroke for controls, with visible action text or accessible names.

## Interaction and verification

- Use 44px controls, visible focus, keyboard activation and text alongside icons.
- Use native modal dialogs with a close button, Escape and focus return. Escape dismisses the innermost panel first. See the [WAI dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).
- Follow [Carbon motion guidance](https://carbondesignsystem.com/elements/motion/overview/). Highlight controls in 160ms. Switch active steps in 220ms. Center short tasks in a dialog on desktop and anchor them to the bottom on phones. Closing immediately removes it, even mid-animation. Disable transitions and entrance effects for reduced motion.
- Verify desktop, tablet and phone widths. Test drafting, editing, source and booking links, copy failure, step completion, restart and Escape. Verify exports clearly distinguish the original report from the edited checklist.
