for (const name of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) {
  if (!process.env[name] || process.env[name] === 'CHANGEME') {
    throw new Error('Missing hosted build configuration: ' + name);
  }
}
