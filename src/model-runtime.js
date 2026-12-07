export const RESIDENT_MODEL_PROTOCOL = 'songfeng.resident.decision.v1'

/**
 * The adapter selects one offered action. Only the engine can move residents,
 * mutate the town, or decide whether the selected action is still available.
 */
export function createModelRuntime({ timeoutMs = 2100, maxConcurrent = 3, maxStartsPerMinute = 32 } = {}) {
  const providers = new Map()
  const active = new Map()
  const starts = []
  let nextId = 0

  function register(name, decide) {
    if (typeof name !== 'string' || !/^[\w.-]{1,80}$/.test(name) || typeof decide !== 'function') {
      throw new TypeError('A resident adapter needs a provider ID and a decision function.')
    }
    providers.set(name, decide)
    return () => {
      if (providers.get(name) !== decide) return
      providers.delete(name)
      for (const [id, request] of active) if (request.provider === name) cancel(id)
    }
  }

  function cancel(id) {
    const request = active.get(id)
    if (!request) return
    active.delete(id)
    clearTimeout(request.timer)
    request.controller.abort()
  }

  function submit(residentId, binding, context, settle) {
    const decide = providers.get(binding?.provider)
    if (!decide || active.has(residentId) || active.size >= maxConcurrent) return null
    const now = Date.now()
    while (starts.length && starts[0] < now - 60_000) starts.shift()
    if (starts.length >= maxStartsPerMinute) return null
    starts.push(now)

    const token = ++nextId
    const controller = new AbortController()
    const offered = new Set(context.options.map(option => option.id))
    function done(response, error) {
      if (active.get(residentId)?.token !== token) return
      active.delete(residentId)
      clearTimeout(record.timer)
      if (error || !response || !offered.has(response.actionId)) {
        settle(token, null, error ?? 'invalid-action')
        return
      }
      settle(token, {
        actionId: response.actionId,
        reason: typeof response.reason === 'string' ? response.reason.trim().slice(0, 240) : '',
      }, null)
    }

    const record = {
      token, provider: binding.provider, controller,
      timer: setTimeout(() => {
        controller.abort()
        done(null, 'timeout')
      }, timeoutMs),
    }
    active.set(residentId, record)
    Promise.resolve().then(() => {
      if (controller.signal.aborted) return null
      return decide({
        protocol: RESIDENT_MODEL_PROTOCOL,
        model: binding.model,
        task: 'choose-action',
        context,
      }, { signal: controller.signal })
    }).then(result => done(result, null), () => done(null, 'adapter-error'))
    return token
  }

  function cancelAll() {
    for (const id of active.keys()) cancel(id)
  }

  return { register, submit, cancel, cancelAll, available: provider => providers.has(provider) }
}

export function checkBinding(binding) {
  if (binding == null) return null
  if (typeof binding.provider !== 'string' || !/^[\w.-]{1,80}$/.test(binding.provider)
    || typeof binding.model !== 'string' || !binding.model.trim() || binding.model.length > 160) {
    throw new TypeError('A model binding needs provider and model identifiers.')
  }
  return { provider: binding.provider, model: binding.model.trim() }
}
