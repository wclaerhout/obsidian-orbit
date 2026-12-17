import { Plugin, WorkspaceLeaf } from "obsidian";
import { DEFAULT_SETTINGS, OrbitSettingTab, OrbitSettings } from "./settings";
import { OrbitView, VIEW_TYPE_ORBIT } from "./view";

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
