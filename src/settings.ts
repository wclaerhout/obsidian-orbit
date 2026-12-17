import { App, PluginSettingTab, Setting } from "obsidian";
import type OrbitPlugin from "./main";
import type { DateStyle } from "./parse";

export interface OrbitSettings {
	projectFolder: string;
	projectTag: string;
	collectFolderTasks: boolean;
	topTasks: number;
	soonDays: number;
	hiddenStatuses: string;
	dateStyle: DateStyle;
	addDoneDate: boolean;
	taskHeading: string;
	openOnStartup: boolean;
	theme: OrbitTheme;
	groundImage: string;
}

export type OrbitTheme = "orbit" | "balloons";

export const DEFAULT_SETTINGS: OrbitSettings = {
	projectFolder: "Projects",
	projectTag: "project",
	collectFolderTasks: true,
	topTasks: 3,
	soonDays: 7,
	hiddenStatuses: "done, archived",
	dateStyle: "tasks",
	addDoneDate: true,
	taskHeading: "Tasks",
	openOnStartup: false,
	theme: "orbit",
	groundImage: "",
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
			.setName("Collect tasks from the whole project folder")
			.setDesc("For subfolder projects: also show tasks from the other notes in that subfolder (meeting notes, paper notes, ...).")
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
			.setName("Theme")
			.setDesc("Orbit: circles with a progress ring. Balloons: each project is a balloon floating in a soft sky.")
			.addDropdown((d) =>
				d
					.addOption("orbit", "Orbit")
					.addOption("balloons", "Balloons")
					.setValue(s.theme)
					.onChange(async (v) => {
						s.theme = v as OrbitTheme;
						await save();
					})
			);

		new Setting(containerEl)
			.setName("Bottom image (balloons theme)")
			.setDesc(
				"Optional picture along the bottom of the board, e.g. a landscape or skyline. Give a vault path or [[link]] to an image (best a wide PNG with a transparent sky). Empty = simple hills."
			)
			.addText((t) =>
				t
					.setPlaceholder("Attachments/skyline.png")
					.setValue(s.groundImage)
					.onChange(async (v) => {
						s.groundImage = v.trim();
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
	}
}
