class FormBuilder {
	constructor() {
		this.fields = [];
		this.selectedId = null;
		this.draggingId = null;
		this.previewMode = false;
		this.history = [];
		this.historyIndex = -1;
		this.dropIndicator = document.createElement("div");
		this.dropIndicator.className = "drop-indicator";
		this.storageKey = "formBuilderState";
	}

	init() {
		this.cacheDom();
		this.bindEvents();
		this.loadFromStorage();
		this.renderAll();
		this.pushHistory();
	}

	cacheDom() {
		this.palette = document.getElementById("field-palette");
		this.canvas = document.getElementById("form-canvas");
		this.propertiesPanel = document.getElementById("properties-panel");
		this.jsonOutput = document.getElementById("json-output");
		this.htmlOutput = document.getElementById("html-output");
		this.previewBtn = document.getElementById("toggle-preview");
		this.themeBtn = document.getElementById("toggle-theme");
		this.undoBtn = document.getElementById("undo-btn");
		this.redoBtn = document.getElementById("redo-btn");
		this.generateJsonBtn = document.getElementById("generate-json");
		this.generateHtmlBtn = document.getElementById("generate-html");
		this.exportJsonBtn = document.getElementById("export-json");
		this.importJsonInput = document.getElementById("import-json");
	}

	bindEvents() {
		this.palette.addEventListener("dragstart", (event) => {
			const item = event.target.closest(".palette-item");
			if (!item) return;
			event.dataTransfer.setData("text/plain", `palette:${item.dataset.type}`);
		});

		this.palette.addEventListener("touchstart", (event) => {
			const item = event.target.closest(".palette-item");
			if (!item) return;
			event.preventDefault();
			this.addField(item.dataset.type, this.fields.length);
		});

		this.canvas.addEventListener("dragover", (event) => {
			event.preventDefault();
			this.canvas.classList.add("drag-over");
			const index = this.getDropIndex(event.clientY);
			this.showDropIndicator(index);
		});

		this.canvas.addEventListener("dragleave", () => {
			this.canvas.classList.remove("drag-over");
		});

		this.canvas.addEventListener("drop", (event) => {
			event.preventDefault();
			this.canvas.classList.remove("drag-over");
			const data = event.dataTransfer.getData("text/plain");
			const index = this.getDropIndex(event.clientY);
			if (data.startsWith("palette:")) {
				const type = data.split(":")[1];
				this.addField(type, index);
			} else if (data.startsWith("field:")) {
				const id = data.split(":")[1];
				this.moveField(id, index);
			}
			this.hideDropIndicator();
		});

		this.canvas.addEventListener("click", (event) => {
			const actionBtn = event.target.closest("[data-action]");
			if (actionBtn) {
				const card = actionBtn.closest(".field-card");
				if (!card) return;
				const id = card.dataset.id;
				const action = actionBtn.dataset.action;
				if (action === "delete") this.deleteField(id);
				if (action === "duplicate") this.duplicateField(id);
				if (action === "move-up") this.moveFieldByOffset(id, -1);
				if (action === "move-down") this.moveFieldByOffset(id, 1);
				return;
			}

			const card = event.target.closest(".field-card");
			if (card) this.selectField(card.dataset.id);
		});

		this.canvas.addEventListener("dragstart", (event) => {
			const card = event.target.closest(".field-card");
			if (!card) return;
			this.draggingId = card.dataset.id;
			card.classList.add("dragging");
			event.dataTransfer.setData("text/plain", `field:${card.dataset.id}`);
		});

		this.canvas.addEventListener("dragend", () => {
			const dragging = this.canvas.querySelector(".field-card.dragging");
			if (dragging) dragging.classList.remove("dragging");
			this.draggingId = null;
			this.hideDropIndicator();
		});

		this.canvas.addEventListener("touchstart", (event) => {
			const card = event.target.closest(".field-card");
			if (!card || this.previewMode) return;
			this.draggingId = card.dataset.id;
			card.classList.add("dragging");
		});

		this.canvas.addEventListener(
			"touchmove",
			(event) => {
				if (!this.draggingId || this.previewMode) return;
				event.preventDefault();
				const touch = event.touches[0];
				const index = this.getDropIndex(touch.clientY);
				this.showDropIndicator(index);
			},
			{ passive: false }
		);

		this.canvas.addEventListener("touchend", (event) => {
			if (!this.draggingId || this.previewMode) return;
			const touch = event.changedTouches[0];
			const index = this.getDropIndex(touch.clientY);
			this.moveField(this.draggingId, index);
			const dragging = this.canvas.querySelector(".field-card.dragging");
			if (dragging) dragging.classList.remove("dragging");
			this.draggingId = null;
			this.hideDropIndicator();
		});

		this.propertiesPanel.addEventListener("input", (event) => {
			const input = event.target;
			const prop = input.dataset.prop;
			if (!prop || !this.selectedId) return;
			const field = this.getField(this.selectedId);
			if (!field) return;

			if (prop === "required") {
				field.required = input.checked;
			} else if (prop === "options") {
				field.options = input.value
					.split("\n")
					.map((option) => option.trim())
					.filter(Boolean);
			} else {
				field[prop] = input.value;
			}
			this.onChange();
		});

		this.propertiesPanel.addEventListener("click", (event) => {
			const action = event.target.dataset.action;
			if (!action || !this.selectedId) return;
			if (action === "delete") this.deleteField(this.selectedId);
			if (action === "duplicate") this.duplicateField(this.selectedId);
		});

		this.previewBtn.addEventListener("click", () => {
			this.previewMode = !this.previewMode;
			this.previewBtn.textContent = this.previewMode ? "Exit Preview" : "Preview";
			this.renderAll();
		});

		this.themeBtn.addEventListener("click", () => {
			document.body.classList.toggle("dark");
		});

		this.undoBtn.addEventListener("click", () => this.undo());
		this.redoBtn.addEventListener("click", () => this.redo());

		this.generateJsonBtn.addEventListener("click", () => this.renderOutputs());
		this.generateHtmlBtn.addEventListener("click", () => this.renderOutputs());

		this.exportJsonBtn.addEventListener("click", () => this.exportJson());

		this.importJsonInput.addEventListener("change", (event) => {
			const file = event.target.files[0];
			if (!file) return;
			const reader = new FileReader();
			reader.onload = () => {
				try {
					const data = JSON.parse(reader.result);
					if (!Array.isArray(data)) throw new Error("Invalid data");
					this.fields = data.map((field) => ({
						...field,
						id: field.id || this.generateId(),
					}));
					this.selectedId = null;
					this.onChange();
				} catch (error) {
					alert("Invalid JSON file.");
				}
			};
			reader.readAsText(file);
			event.target.value = "";
		});
	}

	generateId() {
		return `field_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
	}

	getDefaultLabel(type) {
		const labels = {
			text: "Text Input",
			email: "Email",
			password: "Password",
			number: "Number",
			textarea: "Textarea",
			radio: "Radio Group",
			checkbox: "Checkbox Group",
			select: "Dropdown",
			date: "Date",
			submit: "Submit",
		};
		return labels[type] || "Field";
	}

	createField(type) {
		return {
			id: this.generateId(),
			type,
			label: this.getDefaultLabel(type),
			placeholder: type === "submit" ? "" : "Enter value",
			required: false,
			options: ["Option 1", "Option 2"],
		};
	}

	addField(type, index) {
		const field = this.createField(type);
		const insertIndex = Number.isInteger(index) ? index : this.fields.length;
		this.fields.splice(insertIndex, 0, field);
		this.selectField(field.id);
		this.onChange();
	}

	moveField(id, index) {
		const currentIndex = this.fields.findIndex((field) => field.id === id);
		if (currentIndex === -1) return;
		const [field] = this.fields.splice(currentIndex, 1);
		const targetIndex = Math.min(Math.max(index, 0), this.fields.length);
		this.fields.splice(targetIndex, 0, field);
		this.onChange(false);
	}

	moveFieldByOffset(id, offset) {
		const currentIndex = this.fields.findIndex((field) => field.id === id);
		if (currentIndex === -1) return;
		const targetIndex = currentIndex + offset;
		if (targetIndex < 0 || targetIndex >= this.fields.length) return;
		this.moveField(id, targetIndex);
	}

	deleteField(id) {
		this.fields = this.fields.filter((field) => field.id !== id);
		if (this.selectedId === id) this.selectedId = null;
		this.onChange();
	}

	duplicateField(id) {
		const field = this.getField(id);
		if (!field) return;
		const copy = { ...field, id: this.generateId(), label: `${field.label} Copy` };
		const index = this.fields.findIndex((item) => item.id === id);
		this.fields.splice(index + 1, 0, copy);
		this.selectField(copy.id);
		this.onChange();
	}

	selectField(id) {
		this.selectedId = id;
		this.renderCanvas();
		this.renderProperties();
	}

	getField(id) {
		return this.fields.find((field) => field.id === id);
	}

	getDropIndex(clientY) {
		const cards = Array.from(this.canvas.querySelectorAll(".field-card"));
		const index = cards.findIndex((card) => {
			const rect = card.getBoundingClientRect();
			return clientY < rect.top + rect.height / 2;
		});
		return index === -1 ? this.fields.length : index;
	}

	showDropIndicator(index) {
		this.hideDropIndicator();
		const cards = this.canvas.querySelectorAll(".field-card");
		if (cards[index]) {
			this.canvas.insertBefore(this.dropIndicator, cards[index]);
		} else {
			this.canvas.appendChild(this.dropIndicator);
		}
	}

	hideDropIndicator() {
		if (this.dropIndicator.parentNode) {
			this.dropIndicator.parentNode.removeChild(this.dropIndicator);
		}
	}

	onChange(pushHistory = true) {
		if (pushHistory) this.pushHistory();
		this.saveToStorage();
		this.renderAll();
	}

	pushHistory() {
		const snapshot = JSON.stringify(this.fields);
		if (this.history[this.historyIndex] === snapshot) return;
		this.history = this.history.slice(0, this.historyIndex + 1);
		this.history.push(snapshot);
		this.historyIndex = this.history.length - 1;
	}

	undo() {
		if (this.historyIndex <= 0) return;
		this.historyIndex -= 1;
		this.fields = JSON.parse(this.history[this.historyIndex]);
		this.selectedId = null;
		this.renderAll();
		this.saveToStorage();
	}

	redo() {
		if (this.historyIndex >= this.history.length - 1) return;
		this.historyIndex += 1;
		this.fields = JSON.parse(this.history[this.historyIndex]);
		this.selectedId = null;
		this.renderAll();
		this.saveToStorage();
	}

	saveToStorage() {
		localStorage.setItem(this.storageKey, JSON.stringify(this.fields));
	}

	loadFromStorage() {
		const raw = localStorage.getItem(this.storageKey);
		if (!raw) return;
		try {
			const data = JSON.parse(raw);
			if (Array.isArray(data)) this.fields = data;
		} catch (error) {
			this.fields = [];
		}
	}

	renderAll() {
		this.renderCanvas();
		this.renderProperties();
		this.renderOutputs();
	}

	renderCanvas() {
		this.canvas.innerHTML = "";
		if (this.previewMode) {
			this.renderPreview();
			return;
		}

		if (this.fields.length === 0) {
			const empty = document.createElement("div");
			empty.className = "empty-state";
			empty.textContent = "Drag fields here to start building your form.";
			this.canvas.appendChild(empty);
			return;
		}

		this.fields.forEach((field) => {
			const card = document.createElement("div");
			card.className = "field-card";
			if (field.id === this.selectedId) card.classList.add("selected");
			card.dataset.id = field.id;
			card.draggable = true;

			const info = document.createElement("div");
			info.className = "field-info";
			const label = document.createElement("strong");
			label.textContent = field.label;
			const type = document.createElement("span");
			type.className = "field-type";
			type.textContent = field.type;
			info.appendChild(label);
			info.appendChild(type);

			const actions = document.createElement("div");
			actions.className = "field-actions";
			if (field.required) {
				const chip = document.createElement("span");
				chip.className = "chip";
				chip.textContent = "Required";
				actions.appendChild(chip);
			}

			actions.appendChild(this.createActionButton("duplicate", "Dup"));
			actions.appendChild(this.createActionButton("delete", "Del"));
			actions.appendChild(this.createActionButton("move-up", "Up"));
			actions.appendChild(this.createActionButton("move-down", "Down"));

			card.appendChild(info);
			card.appendChild(actions);
			this.canvas.appendChild(card);
		});
	}

	renderPreview() {
		if (this.fields.length === 0) {
			const empty = document.createElement("div");
			empty.className = "empty-state";
			empty.textContent = "No fields to preview yet.";
			this.canvas.appendChild(empty);
			return;
		}

		const form = document.createElement("form");
		form.className = "preview-form";
		form.addEventListener("submit", (event) => event.preventDefault());

		this.fields.forEach((field) => {
			const wrapper = document.createElement("div");
			wrapper.className = "preview-field";
			const label = document.createElement("label");
			label.textContent = field.label;
			label.htmlFor = field.id;
			wrapper.appendChild(label);

			const input = this.buildPreviewInput(field);
			wrapper.appendChild(input);
			form.appendChild(wrapper);
		});

		const hint = document.createElement("p");
		hint.className = "muted";
		hint.textContent = "Preview mode: validation enabled.";
		this.canvas.appendChild(form);
		this.canvas.appendChild(hint);
	}

	buildPreviewInput(field) {
		const baseProps = {
			id: field.id,
			name: field.id,
			required: field.required,
		};

		if (field.type === "textarea") {
			const textarea = document.createElement("textarea");
			textarea.placeholder = field.placeholder || "";
			Object.assign(textarea, baseProps);
			return textarea;
		}

		if (field.type === "select") {
			const select = document.createElement("select");
			Object.assign(select, baseProps);
			if (field.placeholder) {
				const placeholderOption = document.createElement("option");
				placeholderOption.value = "";
				placeholderOption.textContent = field.placeholder;
				select.appendChild(placeholderOption);
			}
			field.options.forEach((option) => {
				const opt = document.createElement("option");
				opt.value = option;
				opt.textContent = option;
				select.appendChild(opt);
			});
			return select;
		}

		if (field.type === "radio" || field.type === "checkbox") {
			const group = document.createElement("div");
			field.options.forEach((option, index) => {
				const optionWrap = document.createElement("label");
				optionWrap.style.display = "flex";
				optionWrap.style.alignItems = "center";
				optionWrap.style.gap = "8px";
				const input = document.createElement("input");
				input.type = field.type;
				input.name = field.id;
				input.value = option;
				input.required = field.required && index === 0;
				const text = document.createElement("span");
				text.textContent = option;
				optionWrap.appendChild(input);
				optionWrap.appendChild(text);
				group.appendChild(optionWrap);
			});
			return group;
		}

		const input = document.createElement("input");
		input.type = field.type === "submit" ? "submit" : field.type;
		input.value = field.type === "submit" ? field.label : "";
		input.placeholder = field.placeholder || "";
		Object.assign(input, baseProps);
		return input;
	}

	renderProperties() {
		this.propertiesPanel.innerHTML = "";
		if (this.previewMode) {
			this.propertiesPanel.innerHTML =
				"<p class='muted'>Exit preview to edit field properties.</p>";
			return;
		}

		const field = this.getField(this.selectedId);
		if (!field) {
			this.propertiesPanel.innerHTML =
				"<p class='muted'>Select a field to edit its settings.</p>";
			return;
		}

		this.propertiesPanel.appendChild(this.renderInputRow("Label", "label", field.label));

		if (this.supportsPlaceholder(field.type)) {
			this.propertiesPanel.appendChild(
				this.renderInputRow("Placeholder", "placeholder", field.placeholder)
			);
		}

		const requiredRow = document.createElement("div");
		requiredRow.className = "row inline";
		const requiredLabel = document.createElement("label");
		requiredLabel.textContent = "Required";
		const requiredToggle = document.createElement("input");
		requiredToggle.type = "checkbox";
		requiredToggle.dataset.prop = "required";
		requiredToggle.checked = field.required;
		requiredRow.appendChild(requiredLabel);
		requiredRow.appendChild(requiredToggle);
		this.propertiesPanel.appendChild(requiredRow);

		if (this.supportsOptions(field.type)) {
			const optionsRow = document.createElement("div");
			optionsRow.className = "row";
			const optionsLabel = document.createElement("label");
			optionsLabel.textContent = "Options";
			const optionsInput = document.createElement("textarea");
			optionsInput.rows = 4;
			optionsInput.dataset.prop = "options";
			optionsInput.value = field.options.join("\n");
			const hint = document.createElement("span");
			hint.className = "hint";
			hint.textContent = "One option per line";
			optionsRow.appendChild(optionsLabel);
			optionsRow.appendChild(optionsInput);
			optionsRow.appendChild(hint);
			this.propertiesPanel.appendChild(optionsRow);
		}

		const actionRow = document.createElement("div");
		actionRow.className = "row";
		const dupBtn = document.createElement("button");
		dupBtn.type = "button";
		dupBtn.className = "btn small";
		dupBtn.textContent = "Duplicate Field";
		dupBtn.dataset.action = "duplicate";
		const delBtn = document.createElement("button");
		delBtn.type = "button";
		delBtn.className = "btn small ghost";
		delBtn.textContent = "Delete Field";
		delBtn.dataset.action = "delete";
		actionRow.appendChild(dupBtn);
		actionRow.appendChild(delBtn);
		this.propertiesPanel.appendChild(actionRow);
	}

	renderInputRow(labelText, prop, value) {
		const row = document.createElement("div");
		row.className = "row";
		const label = document.createElement("label");
		label.textContent = labelText;
		const input = document.createElement("input");
		input.type = "text";
		input.dataset.prop = prop;
		input.value = value || "";
		row.appendChild(label);
		row.appendChild(input);
		return row;
	}

	renderOutputs() {
		this.jsonOutput.value = JSON.stringify(this.fields, null, 2);
		this.htmlOutput.value = this.generateHtml();
	}

	supportsPlaceholder(type) {
		return ["text", "email", "password", "number", "textarea", "select", "date"].includes(type);
	}

	supportsOptions(type) {
		return ["radio", "checkbox", "select"].includes(type);
	}

	createActionButton(action, label) {
		const button = document.createElement("button");
		button.type = "button";
		button.className = "btn small ghost";
		button.textContent = label;
		button.dataset.action = action;
		return button;
	}

	generateHtml() {
		const lines = ["<form>"];
		this.fields.forEach((field) => {
			const id = field.id;
			lines.push(`  <label for=\"${id}\">${field.label}</label>`);
			if (field.type === "textarea") {
				lines.push(
					`  <textarea id=\"${id}\" name=\"${id}\" placeholder=\"${field.placeholder || ""}\"${
						field.required ? " required" : ""
					}></textarea>`
				);
			} else if (field.type === "select") {
				lines.push(`  <select id=\"${id}\" name=\"${id}\"${field.required ? " required" : ""}>`);
				if (field.placeholder) {
					lines.push(`    <option value=\"\">${field.placeholder}</option>`);
				}
				field.options.forEach((option) => {
					lines.push(`    <option value=\"${option}\">${option}</option>`);
				});
				lines.push("  </select>");
			} else if (field.type === "radio" || field.type === "checkbox") {
				field.options.forEach((option, index) => {
					lines.push("  <label>");
					lines.push(
						`    <input type=\"${field.type}\" name=\"${id}\" value=\"${option}\"${
							field.required && index === 0 ? " required" : ""
						} /> ${option}`
					);
					lines.push("  </label>");
				});
			} else {
				const type = field.type === "submit" ? "submit" : field.type;
				const valueAttr = field.type === "submit" ? ` value=\"${field.label}\"` : "";
				const placeholderAttr = field.placeholder ? ` placeholder=\"${field.placeholder}\"` : "";
				const requiredAttr = field.required ? " required" : "";
				lines.push(
					`  <input type=\"${type}\" id=\"${id}\" name=\"${id}\"${valueAttr}${placeholderAttr}${requiredAttr} />`
				);
			}
		});
		lines.push("</form>");
		return lines.join("\n");
	}

	exportJson() {
		const blob = new Blob([JSON.stringify(this.fields, null, 2)], { type: "application/json" });
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = "form-builder.json";
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		URL.revokeObjectURL(url);
	}
}

document.addEventListener("DOMContentLoaded", () => {
	const builder = new FormBuilder();
	builder.init();
});
