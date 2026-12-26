// gatelist.pages.dev -> the "eventpass" Worker (same app, same database).
export default { fetch: (request, env) => env.APP.fetch(request) };
