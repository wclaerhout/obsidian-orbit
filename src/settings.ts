import { App, PluginSettingTab, Setting } from "obsidian";
import type OrbitPlugin from "./main";
import type { DateStyle } from "./parse";
import type { CiteFormat } from "./cite";

export interface OrbitSettings {
	projectFolder: string;
	projectTag: string;
	collectFolderTasks: boolean;
	topTasks: number;
	soonDays: number;
	hiddenStatuses: string;
	/** Project kinds, in board order (comma-separated). */
	kinds: string;
	dateStyle: DateStyle;
	addDoneDate: boolean;
	taskHeading: string;
	openOnStartup: boolean;
	/** Folder with literature notes; empty = look for a usual name (Literature, References, ...). */
	literatureFolder: string;
	/** Format of "Copy citekeys". */
	citeFormat: CiteFormat;
	/** Zotero collection that holds one collection per project. */
	zoteroParent: string;
	/** Notes in a folder with this name (inside a project folder) are meetings. */
	meetingFolder: string;
	/** Notes with this tag are meetings. */
	meetingTag: string;
	/** Note used as the template for "New project"; empty = Orbit's own (templates/Project.md). */
	projectTemplate: string;
	/** Note used as the template for "New meeting"; empty = Orbit's own. */
	meetingTemplate: string;
	/** After "Add", open the note right away (no form in the panel). Thought and meeting: the new note; paper and result: the project note at the new line. */
	openAfter: { thought: boolean; meeting: boolean; paper: boolean; result: boolean };
	/** Fold the Vision block in the project panel (click to open it). */
	collapseVision: boolean;
	/** Version of the stored settings, for one-time changes on update. */
	settingsVersion: number;
	/** Kind shown on the board ("all" = every project); remembered between sessions. */
	boardFilter: string;
	/** Tasks picked for today (at most 3). Only valid on that date; empty again the next day. */
	today: { date: string; keys: string[] };
}

export const DEFAULT_SETTINGS: OrbitSettings = {
	projectFolder: "Projects",
	projectTag: "project",
	collectFolderTasks: false,
	topTasks: 3,
	soonDays: 7,
	hiddenStatuses: "done, archived",
	kinds: "main, teaching, tool, side",
	dateStyle: "tasks",
	addDoneDate: true,
	taskHeading: "Tasks",
	openOnStartup: false,
	literatureFolder: "",
	citeFormat: "latex",
	zoteroParent: "Orbit",
	meetingFolder: "Meetings",
	meetingTag: "meeting",
	meetingTemplate: "",
	projectTemplate: "",
	openAfter: { thought: false, meeting: true, paper: false, result: false },
	collapseVision: false,
	settingsVersion: 2,
	boardFilter: "all",
	today: { date: "", keys: [] },
};

export class OrbitSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: OrbitPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const s = this.plugin.settings;
		const save = async () => {
			await this.plugin.saveSettings();
			this.plugin.refreshViews();
		};

		new Setting(containerEl).setName("Finding projects").setHeading();

		new Setting(containerEl)
			.setName("Project folder")
			.setDesc(
				"Every note directly in this folder is a project. A subfolder is a project too if it has a note with the same name as the folder (or index.md / README.md). Leave empty to use tags only."
			)
			.addText((t) =>
				t.setPlaceholder("Projects").setValue(s.projectFolder).onChange(async (v) => {
					s.projectFolder = v.trim().replace(/^\/+|\/+$/g, "");
					await save();
				})
			);

		new Setting(containerEl)
			.setName("Project tag")
			.setDesc("Notes anywhere in the vault with this tag (or frontmatter `type: project`) are projects too. Leave empty to turn off.")
			.addText((t) =>
				t.setPlaceholder("project").setValue(s.projectTag).onChange(async (v) => {
					s.projectTag = v.trim().replace(/^#/, "");
					await save();
				})
			);

		new Setting(containerEl)
			.setName("Project template")
			.setDesc(
				'The note that "New project" starts from, for example Templates/Project.md. {{title}} and {{date}} are filled in. Leave empty for Orbit\'s own: Vision, Tasks, Tried and Literature.'
			)
			.addText((t) =>
				t.setPlaceholder("Templates/Project.md").setValue(s.projectTemplate).onChange(async (v) => {
					s.projectTemplate = v.trim();
					await save();
				})
			);

		new Setting(containerEl)
			.setName("Collect tasks from every note in the project folder")
			.setDesc(
				"Off: only the project note and meeting notes give tasks; another note joins with `tasks: true` in its properties. On: every note in the project folder gives tasks, except notes with `tasks: false`."
			)
			.addToggle((t) =>
				t.setValue(s.collectFolderTasks).onChange(async (v) => {
					s.collectFolderTasks = v;
					await save();
				})
			);

		new Setting(containerEl)
			.setName("Archive statuses")
			.setDesc(
				"Projects whose frontmatter `status` is one of these go to the Archive instead of the board (comma-separated). The Archive button in a project always uses `archived`."
			)
			.addText((t) =>
				t.setValue(s.hiddenStatuses).onChange(async (v) => {
					s.hiddenStatuses = v;
					await save();
				})
			);

		new Setting(containerEl).setName("Board").setHeading();

		new Setting(containerEl)
			.setName("Project kinds")
			.setDesc(
				"Your own labels for projects, comma-separated. The board groups projects by kind, in this order. Pick a project's kind in its panel, or write `kind: main` in its frontmatter. Projects without a kind come last; pinned projects always come first."
			)
			.addText((t) =>
				t.setPlaceholder("main, tool, side, teaching").setValue(s.kinds).onChange(async (v) => {
					s.kinds = v;
					await save();
				})
			);

		new Setting(containerEl)
			.setName("Tasks per project")
			.setDesc("How many to-dos to show under each circle.")
			.addSlider((sl) =>
				sl
					.setLimits(1, 8, 1)
					.setValue(s.topTasks)
					.setDynamicTooltip()
					.onChange(async (v) => {
						s.topTasks = v;
						await save();
					})
			);

		new Setting(containerEl)
			.setName("\"Due soon\" window (days)")
			.setDesc("Tasks due within this many days jump to the top and count as \"due soon\".")
			.addSlider((sl) =>
				sl
					.setLimits(1, 30, 1)
					.setValue(s.soonDays)
					.setDynamicTooltip()
					.onChange(async (v) => {
						s.soonDays = v;
						await save();
					})
			);

		new Setting(containerEl)
			.setName("Open the board when Obsidian starts")
			.setDesc("Handy if you want it to be the first thing you see in the morning.")
			.addToggle((t) =>
				t.setValue(s.openOnStartup).onChange(async (v) => {
					s.openOnStartup = v;
					await save();
				})
			);

		new Setting(containerEl)
			.setName("Fold the Vision")
			.setDesc("Show the Vision in the project panel folded, as one line; click it to read it all.")
			.addToggle((t) =>
				t.setValue(s.collapseVision).onChange(async (v) => {
					s.collapseVision = v;
					await save();
				})
			);

		new Setting(containerEl).setName("Add menu").setHeading();
		const openAfter: [keyof OrbitSettings["openAfter"], string, string][] = [
			["meeting", "Meeting: open the new note right away", "On: Add → Meeting makes the meeting note (today's date, your template) and opens it; set date, time and attendees in the note. Off: a short form in the panel first."],
			["thought", "Thought: open the new note right away", "On: Add → Thought makes an empty note in the project folder and opens it. Off: write the thought in the panel."],
			["paper", "Paper: open the project note after adding", "On: after picking a paper, the project note opens at its line under ## Literature, to write why it matters. Off: an optional \"why\" box in the panel."],
			["result", "Result: write it in the project note", "On: Add → Result opens the project note with a new dated line at the top of ## Tried. Off: one line in the panel."],
		];
		for (const [key, name, desc] of openAfter) {
			new Setting(containerEl)
				.setName(name)
				.setDesc(desc)
				.addToggle((t) =>
					t.setValue(s.openAfter[key]).onChange(async (v) => {
						s.openAfter = { ...s.openAfter, [key]: v };
						await save();
					})
				);
		}

		new Setting(containerEl).setName("Meetings").setHeading();

		new Setting(containerEl)
			.setName("Meetings folder")
			.setDesc(
				"Notes in a folder with this name, inside a project folder, are meetings. Their date comes from the `date` property or from a date at the start of the file name. They show up in Coming up and on the timeline."
			)
			.addText((t) =>
				t.setPlaceholder("Meetings").setValue(s.meetingFolder).onChange(async (v) => {
					s.meetingFolder = v.trim();
					await save();
				})
			);

		new Setting(containerEl)
			.setName("Meeting tag")
			.setDesc(
				"Notes with this tag are meetings too, wherever they are in the project folder. A meeting note outside the project folder can point to its project with a `project` property, like project: \"[[Lunar Base]]\"."
			)
			.addText((t) =>
				t.setPlaceholder("meeting").setValue(s.meetingTag).onChange(async (v) => {
					s.meetingTag = v.trim().replace(/^#/, "");
					await save();
				})
			);

		new Setting(containerEl)
			.setName("Meeting template")
			.setDesc(
				'The note that "New meeting" starts from, for example Templates/Meeting.md. {{title}}, {{date}} and {{time}} are filled in; date, time, attendees and the meeting tag are always set in the properties. Leave empty for a plain note with Context, Topics discussed and Notes and questions.'
			)
			.addText((t) =>
				t.setPlaceholder("Templates/Meeting.md").setValue(s.meetingTemplate).onChange(async (v) => {
					s.meetingTemplate = v.trim();
					await save();
				})
			);

		new Setting(containerEl).setName("Writing tasks").setHeading();

		new Setting(containerEl)
			.setName("Date format")
			.setDesc("How due dates and done dates are written in your notes.")
			.addDropdown((d) =>
				d
					.addOption("tasks", "Tasks plugin: 📅 2026-12-20")
					.addOption("dataview", "Dataview: [due:: 2026-12-20]")
					.setValue(s.dateStyle)
					.onChange(async (v) => {
						s.dateStyle = v as DateStyle;
						await save();
					})
			);

		new Setting(containerEl)
			.setName("Add a done date")
			.setDesc("When you tick a task, add the date it was finished (✅ 2026-12-17).")
			.addToggle((t) =>
				t.setValue(s.addDoneDate).onChange(async (v) => {
					s.addDoneDate = v;
					await save();
				})
			);

		new Setting(containerEl)
			.setName("Heading for new tasks")
			.setDesc("Tasks you add from the board go at the end of this section. It is created if missing.")
			.addText((t) =>
				t.setValue(s.taskHeading).onChange(async (v) => {
					s.taskHeading = v.trim() || "Tasks";
					await save();
				})
			);

		new Setting(containerEl).setName("Papers").setHeading();

		new Setting(containerEl)
			.setName("Literature folder")
			.setDesc(
				'Where your paper notes are (for example from Zotero Integration). Leave empty to use a folder called Literature, References, Papers or Zotero. A linked note with a "citekey" property always counts as a paper.'
			)
			.addText((t) =>
				t
					.setPlaceholder("Literature")
					.setValue(s.literatureFolder)
					.onChange(async (v) => {
						s.literatureFolder = v.trim();
						await save();
					})
			);

		new Setting(containerEl)
			.setName("Copy citekeys as")
			.setDesc("What the Copy citekeys button puts on the clipboard.")
			.addDropdown((d) =>
				d
					.addOption("latex", "LaTeX: \\cite{a, b}")
					.addOption("pandoc", "Markdown / Pandoc: [@a; @b]")
					.setValue(s.citeFormat)
					.onChange(async (v) => {
						s.citeFormat = v as "latex" | "pandoc";
						await save();
					})
			);

		new Setting(containerEl)
			.setName("Zotero collection")
			.setDesc(
				'"Make Zotero collection" puts each project\'s papers in a collection inside this one (for example Orbit/Lunar Base). Needs Zotero with Better BibTeX running. The project collection is refilled each time, so keep your own collections elsewhere.'
			)
			.addText((t) =>
				t
					.setPlaceholder("Orbit")
					.setValue(s.zoteroParent)
					.onChange(async (v) => {
						s.zoteroParent = v.trim() || "Orbit";
						await save();
					})
			);
	}
}
