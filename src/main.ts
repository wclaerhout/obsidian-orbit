import { Notice, Plugin, WorkspaceLeaf } from "obsidian";
import { DEFAULT_SETTINGS, OrbitSettingTab, OrbitSettings } from "./settings";
import { OrbitView, VIEW_TYPE_ORBIT } from "./view";
import { ComingUpView, VIEW_TYPE_COMING_UP } from "./comingup";
import { Project, Task, today } from "./projects";
import { renamePickKeys } from "./notetext";

/** How many tasks you can pick for today. */
export const TODAY_MAX = 3;

export default class OrbitPlugin extends Plugin {
	settings: OrbitSettings = DEFAULT_SETTINGS;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.registerView(VIEW_TYPE_ORBIT, (leaf) => new OrbitView(leaf, this));
		this.registerView(VIEW_TYPE_COMING_UP, (leaf) => new ComingUpView(leaf, this));

		this.addRibbonIcon("orbit", "Open Orbit project board", () => void this.activateView());

		this.addCommand({
			id: "open-board",
			name: "Open project board",
			callback: () => void this.activateView(),
		});

		this.addCommand({
			id: "show-coming-up",
			name: "Show coming up (meetings, deadlines, due tasks)",
			callback: () => void this.activateComingUp(),
		});

		this.addCommand({
			id: "new-project",
			name: "New project",
			callback: async () => {
				await this.activateView();
				const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_ORBIT)[0]?.view;
				if (view instanceof OrbitView) view.newProject();
			},
		});

		this.addCommand({
			id: "refresh-board",
			name: "Refresh project board",
			callback: () => this.refreshViews(),
		});

		this.addSettingTab(new OrbitSettingTab(this.app, this));

		// Keep Today picks when their note (or its folder) is renamed or moved.
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				const t = this.settings.today;
				if (!t.keys.length) return;
				const keys = renamePickKeys(t.keys, oldPath, file.path);
				if (keys.some((k, i) => k !== t.keys[i])) {
					this.settings.today = { date: t.date, keys };
					void this.saveSettings();
				}
			})
		);

		this.app.workspace.onLayoutReady(() => {
			if (this.settings.openOnStartup) void this.activateView();
		});
	}

	async activateView(): Promise<void> {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIEW_TYPE_ORBIT)[0] ?? null;
		if (!leaf) {
			leaf = workspace.getLeaf("tab");
			await leaf.setViewState({ type: VIEW_TYPE_ORBIT, active: true });
		}
		await workspace.revealLeaf(leaf);
	}

	/** Open "Coming up" in the right sidebar (or show it if it is already open). */
	async activateComingUp(): Promise<void> {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIEW_TYPE_COMING_UP)[0] ?? null;
		if (!leaf) {
			leaf = workspace.getRightLeaf(false);
			if (!leaf) return;
			await leaf.setViewState({ type: VIEW_TYPE_COMING_UP, active: true });
		}
		await workspace.revealLeaf(leaf);
	}

	/** Open a project's panel on the board; without a board, open the project note. */
	async openProject(p: Project): Promise<void> {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_ORBIT)) {
			if (leaf.view instanceof OrbitView && leaf.view.showProjectByPath(p.file.path)) return;
		}
		await this.app.workspace.getLeaf(false).openFile(p.file);
	}

	/** Coming up follows the board's kind filter: redraw it without reloading. */
	refreshComingUp(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_COMING_UP)) {
			if (leaf.view instanceof ComingUpView) leaf.view.render();
		}
	}

	/** A task is recognised by its note and its text (dates and the tick are left out, so ticking keeps it). */
	todayKey(task: Task): string {
		return `${task.file.path}::${task.text}`;
	}

	/** The tasks picked for today; nothing if they were picked on an earlier day. */
	todayKeys(): string[] {
		const t = this.settings.today;
		return t && t.date === today() ? t.keys : [];
	}

	isToday(task: Task): boolean {
		return this.todayKeys().includes(this.todayKey(task));
	}

	/** Star or unstar a task for today. */
	async toggleToday(task: Task): Promise<void> {
		const key = this.todayKey(task);
		const keys = [...this.todayKeys()];
		const i = keys.indexOf(key);
		if (i >= 0) keys.splice(i, 1);
		else if (keys.length >= TODAY_MAX) {
			new Notice(`Today already has ${TODAY_MAX} tasks. Unstar one first.`);
			return;
		} else keys.push(key);
		this.settings.today = { date: today(), keys };
		await this.saveSettings();
		this.refreshViews();
	}

	/** Forget picks that no longer match a task (renamed or deleted), without a refresh. */
	async pruneToday(found: string[]): Promise<void> {
		const keys = this.todayKeys();
		if (keys.length && keys.some((k) => !found.includes(k))) {
			this.settings.today = { date: today(), keys: keys.filter((k) => found.includes(k)) };
			await this.saveSettings();
		}
	}

	refreshViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_ORBIT)) {
			const view = leaf.view;
			if (view instanceof OrbitView) void view.refresh();
		}
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_COMING_UP)) {
			if (leaf.view instanceof ComingUpView) void leaf.view.refresh();
		}
	}

	async loadSettings(): Promise<void> {
		const data = (await this.loadData()) as Partial<OrbitSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
		this.settings.openAfter = { ...DEFAULT_SETTINGS.openAfter, ...(data?.openAfter ?? {}) };
		// 0.9: checkboxes in thoughts and reading lists no longer reach the board unless the note opts in.
		if (data && (data.settingsVersion ?? 1) < 2) {
			const was = this.settings.collectFolderTasks;
			this.settings.collectFolderTasks = false;
			this.settings.settingsVersion = 2;
			await this.saveSettings();
			if (was) {
				new Notice(
					"Orbit 0.9: only the project note and meeting notes give tasks now. Add `tasks: true` to another note to include it, or turn the old way back on in Orbit's settings.",
					15000
				);
			}
		}
		// Clean up settings from the short-lived Balloons theme (v0.2.0).
		const old = this.settings as unknown as Record<string, unknown>;
		delete old.theme;
		delete old.groundImage;
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}
