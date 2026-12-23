'use strict';

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const { ExitPromptError } = require('@inquirer/core');
const { confirm, select } = require('@inquirer/prompts');

// if you're forking this feel free to change these :) it does make some assumptions elsewhere (branch names)
const repoOrg = 'https://github.com/LostCityRS';
const repos = {
    engine: 'Engine-TS',
    content: 'Content',
    webclient: 'Client-TS',
    javaclient: 'Client-Java'
};

const revInfo = {
    '225': {
        description: 'May 18, 2004'
    },
    '244': {
        description: 'June 28, 2004'
    },
    '245.2': {
        description: 'July 13, 2004'
    },
    '254': {
        description: 'September 7, 2004'
    },
    '274': {
        description: 'November 24, 2004'
    },
    '289': {
        description: 'January 17, 2005',
        recommended: true
    },
    '291': {
        description: 'January 31, 2005',
        wip: true
    },
    '377-wip': {
        description: 'May 5, 2006',
        wip: true,
        noWebclient: true,
        clientBranch: '377'
    }
};

process.chdir(__dirname);

// every npm command started from here inherits these
process.env.npm_config_audit = 'false';
process.env.npm_config_fund = 'false';
process.env.npm_config_loglevel = 'error';
process.env.npm_config_update_notifier = 'false';

let rev;
let carryFrom;

const playerFiles = ['data/players', 'db.sqlite', 'db.sqlite-journal', 'db.sqlite-wal', 'db.sqlite-shm', 'data/config/world.json'];
const databaseFiles = ['db.sqlite', 'db.sqlite-journal', 'db.sqlite-wal', 'db.sqlite-shm'];

function heading(text) {
    console.log(`\n\x1b[1m\x1b[33m${text}\x1b[0m`);
}

async function run(command, args, options = {}) {
    const child = spawn(command, args, { stdio: 'inherit', ...options });

    // Ctrl+C reaches the child by itself, the launcher stays open and returns to the menu
    const ignore = () => {};
    const forward = () => child.kill('SIGTERM');
    process.on('SIGINT', ignore);
    process.on('SIGTERM', forward);

    try {
        return await new Promise((resolve, reject) => {
            child.on('error', reject);
            child.on('close', (code, signal) => resolve(signal ? 130 : code));
        });
    } finally {
        process.off('SIGINT', ignore);
        process.off('SIGTERM', forward);
    }
}

async function npm(args, cwd) {
    const code = await run(`npm ${args}`, [], { shell: true, cwd });
    if (code !== 0) {
        throw new Error(`"npm ${args}" did not finish in the ${cwd} folder. See the messages above for the reason.`);
    }
}

async function download(dir) {
    // git writes the index last, so a clone without one was interrupted
    const gitDir = fs.statSync(`${dir}/.git`, { throwIfNoEntry: false });
    if (gitDir?.isDirectory() && !fs.existsSync(`${dir}/.git/index`)) {
        if (hasPlayerFiles(dir)) {
            throw new Error(`The ${dir} folder looks damaged, but it has characters or settings in it, so it was left alone. Move ${dir} somewhere safe and run this again to download it fresh.`);
        }

        fs.rmSync(dir, { recursive: true, force: true });
    }

    if (fs.existsSync(dir)) {
        return;
    }

    const branch = dir === 'javaclient' ? (revInfo[rev]?.clientBranch ?? rev) : rev;

    heading(`Downloading ${repos[dir]}`);
    const code = await run('git', ['clone', `${repoOrg}/${repos[dir]}`, '--single-branch', '-b', branch, dir]);
    if (code !== 0) {
        throw new Error(`${repos[dir]} could not be downloaded. Check your internet connection and try again.`);
    }
}

async function installEngine() {
    heading('Installing what the engine needs');

    const child = spawn('npm install', { shell: true, cwd: 'engine', stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', data => (output += data));
    child.stderr.on('data', data => (output += data));

    const code = await new Promise((resolve, reject) => {
        child.on('error', reject);
        child.on('close', resolve);
    });

    if (code !== 0) {
        throw new Error(`The engine could not be installed. Check your internet connection and try again.\n${output.trim()}`);
    }
}

function readWorld() {
    const world = {
        id: 10,
        port: 43594,
        members: true,
        webPort: process.platform === 'win32' || process.platform === 'darwin' ? 80 : 8888,
        managementPort: 8898
    };

    if (fs.existsSync('engine/data/config/world.json')) {
        const { node, web } = JSON.parse(fs.readFileSync('engine/data/config/world.json', 'utf8'));
        world.id = node?.id ?? world.id;
        world.port = node?.port ?? world.port;
        world.members = node?.members ?? world.members;
        world.webPort = web?.port ?? world.webPort;
        world.managementPort = web?.managementPort ?? world.managementPort;
    }

    return world;
}

function playUrl() {
    const { webPort } = readWorld();
    return `http://localhost${webPort === 80 ? '' : `:${webPort}`}/rs2.cgi`;
}

async function isWorldUp() {
    try {
        const response = await fetch(playUrl(), { signal: AbortSignal.timeout(2000) });
        return response.ok;
    } catch {
        return false;
    }
}

function openBrowser(url) {
    const [command, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : ['xdg-open', [url]];

    spawn(command, args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: true })
        .on('error', () => {})
        .unref();
}

async function startWorld({ installed = false, onReady = () => openBrowser(playUrl()) } = {}) {
    if (await isWorldUp()) {
        console.log(`Your world is already running at ${playUrl()}`);
        await onReady();
        return;
    }

    if (!installed) {
        await installEngine();
    }

    heading('Starting your world');
    console.log('The first start can take a few minutes. Press Ctrl+C to stop the world and come back to the menu.\n');

    let stopped = false;
    const world = run(process.execPath, ['--import', 'tsx', 'src/app.ts'], { cwd: 'engine' }).finally(() => {
        stopped = true;
    });

    const ready = (async () => {
        while (!stopped) {
            if (await isWorldUp()) {
                await onReady();
                return;
            }

            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    })();

    const [code] = await Promise.all([world, ready]);
    if (code !== 0 && code !== 130) {
        throw new Error('The world stopped because of a problem. See the messages above for the reason.');
    }
}

async function setup() {
    if (await isWorldUp()) {
        const url = `http://localhost:${readWorld().managementPort}/setup`;
        console.log(`Your world is running. Change its settings at ${url}, then restart it.`);
        openBrowser(url);
        return;
    }

    await installEngine();

    heading('Opening setup in your browser');
    console.log('The world starts from that page. Press Ctrl+C to stop and come back to the menu.\n');

    const code = await run(process.execPath, ['--import', 'tsx', 'src/setup.ts'], { cwd: 'engine' });
    if (code !== 0 && code !== 130) {
        throw new Error('Setup stopped because of a problem. See the messages above for the reason.');
    }
}

function isConfigured() {
    return fs.existsSync('engine/data/config/world.json');
}

async function downloadJavaClient() {
    if (!process.env.JAVA_HOME && spawnSync('java', ['-version'], { stdio: 'ignore' }).status !== 0) {
        throw new Error('The Java client needs Java. Install it from https://adoptium.net and try again.');
    }

    await download('javaclient');
}

async function startJavaClient() {
    await downloadJavaClient();

    const { id, port, members } = readWorld();
    const args = `${id} ${port - 43594} highmem ${members ? 'members' : 'free'}${rev === '225' ? '' : ' 32'}`;

    await startWorld({
        onReady: () => run(`${gradlew()} run --args="${args}"`, [], { shell: true, cwd: 'javaclient' })
    });
}

function gradlew() {
    return process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
}

function hasPlayerFiles(engineDir) {
    return playerFiles.some(file => fs.existsSync(path.join(engineDir, file)));
}

function hasSaves(engineDir) {
    const players = path.join(engineDir, 'data/players');
    return fs.existsSync(players) && fs.readdirSync(players, { recursive: true }).some(file => file.endsWith('.sav'));
}

function timestamp() {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
}

function backup(engineDir, version, stamp) {
    if (!hasPlayerFiles(engineDir)) {
        return;
    }

    const dest = path.join('backups', stamp, version);
    for (const file of playerFiles) {
        const from = path.join(engineDir, file);
        if (fs.existsSync(from)) {
            fs.cpSync(from, path.join(dest, file), { recursive: true, preserveTimestamps: true, force: false, errorOnExist: true });
        }
    }

    console.log(`Backed up the characters and settings of version ${version} to ${dest}`);
}

function newer(from, to) {
    const target = fs.statSync(to, { throwIfNoEntry: false });
    return !target || fs.statSync(from).mtimeMs > target.mtimeMs;
}

function carryOver(fromDir, toDir) {
    let copied = 0;
    let kept = 0;

    const players = path.join(fromDir, 'data/players');
    if (fs.existsSync(players)) {
        for (const file of fs.readdirSync(players, { recursive: true })) {
            const from = path.join(players, file);
            const to = path.join(toDir, 'data/players', file);
            if (!fs.statSync(from).isFile()) {
                continue;
            }

            if (newer(from, to)) {
                fs.cpSync(from, to, { preserveTimestamps: true });
                copied++;
            } else {
                kept++;
            }
        }
    }

    const database = path.join(fromDir, 'db.sqlite');
    if (fs.existsSync(database) && newer(database, path.join(toDir, 'db.sqlite'))) {
        for (const file of databaseFiles) {
            const from = path.join(fromDir, file);
            const to = path.join(toDir, file);
            if (fs.existsSync(from)) {
                fs.cpSync(from, to, { preserveTimestamps: true });
            } else {
                fs.rmSync(to, { force: true });
            }
        }
    }

    const world = path.join(fromDir, 'data/config/world.json');
    const targetWorld = path.join(toDir, 'data/config/world.json');
    if (fs.existsSync(world)) {
        const config = JSON.parse(fs.readFileSync(world, 'utf8'));
        const target = fs.existsSync(targetWorld) ? JSON.parse(fs.readFileSync(targetWorld, 'utf8')) : {};

        if (target.engine?.revision !== undefined) {
            config.engine = { ...config.engine, revision: target.engine.revision };
        } else if (config.engine) {
            delete config.engine.revision;
        }

        fs.mkdirSync(path.dirname(targetWorld), { recursive: true });
        fs.writeFileSync(targetWorld, JSON.stringify(config, null, 4) + '\n');
    }

    console.log(`Copied ${copied} character file${copied === 1 ? '' : 's'} to version ${rev}${kept > 0 ? `, ${kept} were already up to date there` : ''}.`);
}

async function requireWorldStopped(action) {
    if (await isWorldUp()) {
        throw new Error(`Stop the world before you ${action}, so characters are not being saved while they are copied.`);
    }
}

function git(args, cwd) {
    return spawnSync('git', args, { cwd, encoding: 'utf8' }).stdout.trim();
}

async function update() {
    await requireWorldStopped('update');
    backup('engine', rev, timestamp());

    const failed = [];

    for (const dir of Object.keys(repos)) {
        if (!fs.existsSync(`${dir}/.git`)) {
            continue;
        }

        heading(`Updating ${repos[dir]}`);

        // npm rewrites the lockfile on its own, which would block the update
        if (git(['status', '--porcelain', '--', 'package-lock.json'], dir) && !git(['status', '--porcelain', '--', 'package.json'], dir)) {
            git(['checkout', '--', 'package-lock.json'], dir);
        }

        if ((await run('git', ['pull', '--ff-only'], { cwd: dir })) !== 0) {
            failed.push(dir);
        }
    }

    if (failed.length > 0) {
        throw new Error(`Could not update: ${failed.join(', ')}. If you changed files there, commit or undo your changes first. Nothing was overwritten.`);
    }

    console.log('\nEverything is up to date.');
}

async function chooseVersion() {
    const revs = Object.entries(revInfo).sort(([a, infoA], [b, infoB]) => Number(!!infoA.wip) - Number(!!infoB.wip) || parseFloat(b) - parseFloat(a));

    return select({
        message: 'Which version of the game do you want?',
        choices: revs.map(([value, info]) => ({
            name: `${value.padEnd(8)} ${info.description}${info.recommended ? ' (recommended)' : info.wip ? ' (unfinished, for developers)' : ''}`,
            value
        }))
    });
}

function saveVersion(version, from) {
    rev = version;
    carryFrom = from;
    fs.writeFileSync('server.json', JSON.stringify({ rev, carryFrom }, null, 2) + '\n');
}

async function changeVersion() {
    const next = await chooseVersion();
    if (next === rev) {
        return;
    }

    await requireWorldStopped('change version');

    if (parseFloat(next) < parseFloat(rev) && hasSaves('engine')) {
        const proceed = await confirm({
            message: `Version ${next} is older than ${rev}. Your characters will be copied over, but items or progress from ${rev} may be missing or wrong there. A backup is made first. Continue?`,
            default: false
        });

        if (!proceed) {
            return;
        }
    }

    const stamp = timestamp();
    backup('engine', rev, stamp);
    backup(path.join('versions', next, 'engine'), next, stamp);

    // each version keeps its own folder, so saves and settings survive a switch
    const moves = Object.keys(repos).flatMap(dir => [
        [dir, path.join('versions', rev, dir)],
        [path.join('versions', next, dir), dir]
    ]);
    const done = [];

    try {
        for (const [from, to] of moves) {
            if (fs.existsSync(from)) {
                fs.mkdirSync(path.dirname(to), { recursive: true });
                fs.renameSync(from, to);
                done.push([from, to]);
            }
        }
    } catch (err) {
        for (const [from, to] of done.reverse()) {
            fs.renameSync(to, from);
        }

        throw new Error(`The version was not changed because a folder is in use. Stop the world, close any program using these folders and try again. (${err.message})`);
    }

    console.log(`Version ${rev} was kept in ${path.join('versions', rev)}. Switch back at any time.`);
    saveVersion(next, hasPlayerFiles(path.join('versions', rev, 'engine')) ? rev : undefined);
}

async function advancedMenu() {
    const webclient = !revInfo[rev]?.noWebclient;

    const action = await select({
        message: 'Advanced options',
        choices: [
            { name: 'Start world for engine development', description: 'Restarts the world when engine code changes', value: () => npm('run dev', 'engine') },
            {
                name: 'Rebuild game content',
                description: 'Clears the built game files and builds them again',
                value: async () => {
                    await npm('run clean', 'engine');
                    await npm('run build', 'engine');
                }
            },
            {
                name: 'Build web client',
                description: 'Builds the web client from source and puts it in the engine. Needs Bun',
                disabled: webclient ? false : '(not available in this version)',
                value: async () => {
                    if (spawnSync('bun --version', { shell: true, stdio: 'ignore' }).status !== 0) {
                        throw new Error('Building the web client needs Bun. Install it from https://bun.sh and try again.');
                    }

                    await download('webclient');
                    if ((await run('bun install --frozen-lockfile && bun run build', [], { shell: true, cwd: 'webclient' })) !== 0) {
                        throw new Error('The web client could not be built. See the messages above for the reason.');
                    }
                    fs.copyFileSync('webclient/out/client.js', 'engine/public/client/client.js');
                }
            },
            {
                name: 'Build Java client',
                description: 'Needs Java',
                value: async () => {
                    await downloadJavaClient();
                    if ((await run(`${gradlew()} build`, [], { shell: true, cwd: 'javaclient' })) !== 0) {
                        throw new Error('The Java client could not be built. See the messages above for the reason.');
                    }
                }
            },
            { name: 'Back', value: async () => {} }
        ]
    });

    await action();
}

async function mainMenu() {
    const action = await select({
        message: `What would you like to do? (version ${rev})`,
        choices: [
            { name: 'Play', description: 'Starts your world and opens the game in your browser', value: () => startWorld() },
            { name: 'Change settings', description: 'Opens the setup page in your browser', value: setup },
            { name: 'Update', description: 'Downloads the latest changes', value: update },
            { name: 'Change version', description: 'Your characters and settings are backed up and copied to the new version', value: changeVersion },
            { name: 'Play with the Java client', description: 'Uses the original desktop client. Needs Java', value: startJavaClient },
            { name: 'Advanced options', value: advancedMenu },
            { name: 'Quit', value: () => process.exit(0) }
        ],
        pageSize: 10
    });

    await action();
}

async function main() {
    try {
        ({ rev, carryFrom } = JSON.parse(fs.readFileSync('server.json', 'utf8')));
    } catch {
        // missing or damaged, so ask again below
    }

    if (!rev) {
        saveVersion(await chooseVersion());
    }

    let offerSetup = true;

    while (true) {
        try {
            await download('engine');
            await download('content');

            if (carryFrom) {
                carryOver(path.join('versions', carryFrom, 'engine'), 'engine');
                saveVersion(rev);
            }

            if (offerSetup && !isConfigured()) {
                offerSetup = false;
                await setup();
            }
        } catch (err) {
            if (err instanceof ExitPromptError) {
                throw err;
            }

            console.error(`\n\x1b[31m${err.message}\x1b[0m`);
            if (!fs.existsSync('engine') || !fs.existsSync('content')) {
                process.exit(1);
            }
        }

        console.log();

        try {
            const previous = rev;
            await mainMenu();
            offerSetup ||= rev !== previous;
        } catch (err) {
            if (err instanceof ExitPromptError) {
                throw err;
            }

            console.error(`\n\x1b[31m${err.message}\x1b[0m`);
        }
    }
}

main().catch(err => {
    if (err instanceof ExitPromptError) {
        process.exit(0);
    }

    console.error(err);
    process.exit(1);
});
