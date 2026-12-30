/** Where the setup code is, under its field on /login and in first-time setup. */
export function SetupCodeHelp() {
  return (
    <p className="text-muted text-xs">
      The code is in the server&apos;s log, on the newest line that says
      setup_code. With Docker, run{" "}
      <code>docker logs ledgr 2&gt;&amp;1 | grep setup_code</code>
    </p>
  );
}
