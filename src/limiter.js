import { DurableObject } from 'cloudflare:workers'

const HOUR = 36e5

// Counts password tries for one network. A Durable Object handles calls one at a time, so a
// burst of tries cannot slip past the count.
export class Limiter extends DurableObject {
  async take(max) {
    const hour = Math.floor(Date.now() / HOUR)
    const saved = await this.ctx.storage.get('tries')
    const count = saved?.hour === hour ? saved.count + 1 : 1
    if (count > max) return false
    await this.ctx.storage.put('tries', { hour, count })
    await this.ctx.storage.setAlarm(Date.now() + 2 * HOUR)
    return true
  }

  async alarm() {
    await this.ctx.storage.deleteAll()
  }
}
