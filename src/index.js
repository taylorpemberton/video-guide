import guide from '../public/guide.json' with { type: 'json' }
import { serveGuide } from './gate.js'
import { Limiter } from './limiter.js'
import { network } from './network.js'

export { Limiter }

export default {
  fetch(request, env, ctx) {
    // One counter per network, so one visitor's wrong tries never lock out another.
    const counter = env.LIMITER.get(env.LIMITER.idFromName(network(request.headers.get('CF-Connecting-IP') ?? 'local')))
    return serveGuide(request, env, ctx, guide, (max) => counter.take(max))
  },
}
