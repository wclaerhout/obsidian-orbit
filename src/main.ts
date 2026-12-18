import { Notice, Plugin, WorkspaceLeaf } from "obsidian";
import { DEFAULT_SETTINGS, OrbitSettingTab, OrbitSettings } from "./settings";
import { OrbitView, VIEW_TYPE_ORBIT } from "./view";
import { Task, today } from "./projects";

/** How many tasks you can pick for today. */
export const TODAY_MAX = 3;

export default class OrbitPlugin extends Plugin {
	settings: OrbitSettings = DEFAULT_SETTINGS;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.registerView(VIEW_TYPE_ORBIT, (leaf) => new OrbitView(leaf, this));

		this.addRibbonIcon("orbit", "Open Orbit project board", () => void this.activateView());

		this.addCommand({
			id: "open-board",
			name: "Open project board",
			callback: () => void this.activateView(),
		});

		this.addCommand({
			id: "refresh-board",
			name: "Refresh project board",
			callback: () => this.refreshViews(),
		});

		this.addSettingTab(new OrbitSettingTab(this.app, this));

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
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
		// Clean up settings from the short-lived Balloons theme (v0.2.0).
		const old = this.settings as unknown as Record<string, unknown>;
		delete old.theme;
		delete old.groundImage;
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}
