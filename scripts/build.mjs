// SPDX-License-Identifier: Apache-2.0
// Buduje web/index.js. React, router i kontrolki daje XBPM (window.XBPM), więc nie trafiają do paczki.
import * as esbuild from "esbuild";

const HOST = {
  react: "window.XBPM.React",
  "react/jsx-runtime": "window.XBPM.jsx",
  "react-dom": "window.XBPM.dom",
  "react-router-dom": "window.XBPM.router",
  "@xbpm/sdk": "window.XBPM",
};

const host = {
  name: "xbpm-host",
  setup(build) {
    build.onResolve({ filter: /^(react|react\/jsx-runtime|react-dom|react-router-dom|@xbpm\/sdk)$/ }, (a) => ({ path: a.path, namespace: "host" }));
    build.onLoad({ filter: /.*/, namespace: "host" }, (a) => ({ contents: `module.exports = ${HOST[a.path]};`, loader: "js" }));
  },
};

await esbuild.build({
  entryPoints: ["web-src/index.tsx"],
  outfile: "web/index.js",
  bundle: true,
  format: "esm",
  jsx: "automatic",
  minify: true,
  legalComments: "eof",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [host],
});
