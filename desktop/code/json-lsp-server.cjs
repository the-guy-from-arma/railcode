'use strict';
// Bundled server only. No filesystem/HTTP schema providers or project plugins.
const {createConnection}=require('vscode-languageserver/node');
const {startServer}=require('vscode-json-languageserver/out/jsonServer');
startServer(createConnection(process.stdin,process.stdout),{});
