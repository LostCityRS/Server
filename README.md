<div align="center">
    <h1>Lost City</h1>
</div>

> [!NOTE]
> Learn about our history and ethos on our forum: https://lostcity.rs/t/faq-what-is-lost-city/16

This is a higher-level repository that links our other projects. You'll notice it's like home-rolled submodules (without commit references).  
Github won't include submodules in web downloads, and we have a lot of users who end up clicking download zip.

## Getting Started

1. Install [Git](https://git-scm.com/) and [Node.js 24 or newer](https://nodejs.org/). The default options are fine.
2. Download this repo and extract it somewhere on your computer. On GitHub that's **Code > Download ZIP**.
3. Run the start script in the folder you extracted:
    - **Windows:** double-click `start.bat`.
    - **macOS and Linux:** open a terminal in the folder and run `./start.sh`.
4. Choose a version of the game. If you aren't sure, pick the recommended one.
5. A setup page opens in your browser. Choose who the world is for, then press **Save and start world**.
6. Press **Play** when the page says your world is ready.

Keep the terminal window open while you play. Press `ctrl + c` in it to stop the world and go back to the menu.

## Coming back

Run the start script again and choose **Play**. The same menu can also change your settings, download updates and switch versions.

Before an update or a version change, your characters and settings are backed up to the `backups` folder.  
Changing version copies them to the new version, and each version's own copy stays in the `versions` folder.

## Optional tools

You don't need these to play in your browser.

- [Java](https://adoptium.net): only to run or build the Java client.
- [Bun](https://bun.sh): only to build the web client from source.

## Common issues

- **A port is already in use:** another program is using the web port (80 on Windows and macOS, 8888 on Linux). Choose **Change settings** and pick a different web port, such as 8888.
- **An update fails:** you have changed files in that folder. Commit or undo your changes, then update again.

## Docker

```sh
docker build -t lostcity .
docker run -it -v lostcity:/opt/server -p 8888:8888 -p 127.0.0.1:8898:8898 -p 43594:43594 lostcity
```

Open http://localhost:8898/setup when the terminal says to continue setup.

> [!TIP]
> If you're using VS Code (recommended), [we have an extension to install on the marketplace.](https://marketplace.visualstudio.com/items?itemName=2004scape.runescriptlanguage)

## License
This project is licensed under the [MIT License](https://opensource.org/licenses/MIT). See the [LICENSE](LICENSE) file for details.
