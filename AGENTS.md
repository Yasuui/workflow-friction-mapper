# Workflow Friction Mapper

People describe a work process and get back steps, costs and a plan. Some of what they type is private, and some of what a model answers is wrong. Most rules here follow from that.

```bash
npm run lint
npm test        # type check, build and tests
npm run eval    # offline eval of the rules and the reply checker
```

## Rules

- Never store or log what a person types or attaches. `PRIVACY.md` is a promise.
- Treat every model reply as untrusted. It goes through `lib/validate-reply.ts` before anyone sees it, and exports escape it again.
- The app must work with no model. Keep the rules path in `lib/demo-agent.ts` working and tested.
- Do not run `npm run eval:live` without being asked. It spends real credits.
- Never report a live-model score that was not measured. Results go in `docs/evaluation.md`.
- Merging to `main` deploys production.
