// Shown instead of a blank page when the admin panel was built without its settings.
export function SetupNeeded({ missing }: { missing: string[] }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="bg-card max-w-lg rounded-[10px] border p-8">
        <h1 className="font-display text-2xl font-semibold">The admin panel needs its settings</h1>
        <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
          These were empty when the panel was built. On Vercel, add them under Project → Settings → Environment
          Variables, then redeploy.
        </p>
        <ul className="mt-4 space-y-1.5">
          {missing.map((name) => (
            <li key={name} className="bg-muted rounded-md px-3 py-2 font-mono text-[13px]">
              {name}
            </li>
          ))}
        </ul>
      </div>
    </main>
  )
}
