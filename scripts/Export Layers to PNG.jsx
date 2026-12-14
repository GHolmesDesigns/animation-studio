/*
 * Export every layer and layer group from the active Photoshop document as a
 * transparent PNG beside the source document.
 *
 * Run with File > Scripts > Browse... in Photoshop. The source document must
 * have been saved first. The script preserves the original visibility state.
 */
(function () {
  if (app.documents.length === 0) {
    alert("Open a Photoshop document before running this script.");
    return;
  }

  var source = app.activeDocument;
  if (!source.saved) {
    alert("Save the Photoshop document first so the PNGs can be placed in its folder.");
    return;
  }

  var outputFolder = source.path;
  var originalVisibility = [];
  var items = [];

  function collect(container, ancestors) {
    var i;
    for (i = 0; i < container.layers.length; i += 1) {
      var layer = container.layers[i];
      var chain = ancestors.slice(0);
      chain.push(layer);
      originalVisibility.push({ layer: layer, visible: layer.visible });
      items.push({ layer: layer, ancestors: ancestors.slice(0) });
      if (layer.typename === "LayerSet") {
        collect(layer, chain);
      }
    }
  }

  function safeName(name) {
    var cleaned = name.replace(/[\\\\\/:*?"<>|]/g, "_");
    cleaned = cleaned.replace(/[. ]+$/g, "");
    return cleaned.length ? cleaned : "Layer";
  }

  function uniqueFile(name, used) {
    var base = safeName(name);
    var candidate = base;
    var suffix = 2;
    var file = new File(outputFolder.fsName + "/" + candidate + ".png");
    while (used[candidate.toLowerCase()] || file.exists) {
      candidate = base + " (" + suffix + ")";
      suffix += 1;
      file = new File(outputFolder.fsName + "/" + candidate + ".png");
    }
    used[candidate.toLowerCase()] = true;
    return file;
  }

  function hideEverything() {
    var i;
    for (i = 0; i < originalVisibility.length; i += 1) {
      originalVisibility[i].layer.visible = false;
    }
  }

  function showGroupContents(group) {
    var i;
    for (i = 0; i < group.layers.length; i += 1) {
      var child = group.layers[i];
      var j;
      for (j = 0; j < originalVisibility.length; j += 1) {
        if (originalVisibility[j].layer === child) {
          child.visible = originalVisibility[j].visible;
          break;
        }
      }
      if (child.typename === "LayerSet") {
        showGroupContents(child);
      }
    }
  }

  var usedNames = {};
  var exported = 0;
  var failures = [];
  var pngOptions = new ExportOptionsSaveForWeb();
  pngOptions.format = SaveDocumentType.PNG;
  pngOptions.PNG8 = false;
  pngOptions.transparency = true;
  pngOptions.interlaced = false;
  pngOptions.includeProfile = true;

  collect(source, []);
  if (items.length === 0) {
    alert("This document has no layers to export.");
    return;
  }

  try {
    var index;
    for (index = 0; index < items.length; index += 1) {
      var item = items[index];
      try {
        hideEverything();

        var ancestorIndex;
        for (ancestorIndex = 0; ancestorIndex < item.ancestors.length; ancestorIndex += 1) {
          item.ancestors[ancestorIndex].visible = true;
        }

        item.layer.visible = true;
        if (item.layer.typename === "LayerSet") {
          showGroupContents(item.layer);
        }

        source.exportDocument(
          uniqueFile(item.layer.name, usedNames),
          ExportType.SAVEFORWEB,
          pngOptions
        );
        exported += 1;
      } catch (error) {
        failures.push(item.layer.name + ": " + error.message);
      }
    }
  } finally {
    var restoreIndex;
    for (restoreIndex = 0; restoreIndex < originalVisibility.length; restoreIndex += 1) {
      try {
        originalVisibility[restoreIndex].layer.visible = originalVisibility[restoreIndex].visible;
      } catch (restoreError) {}
    }
  }

  var summary = "Exported " + exported + " PNG" + (exported === 1 ? "" : "s") +
    " to:\n" + outputFolder.fsName;
  if (failures.length) {
    summary += "\n\nCould not export " + failures.length + " layer(s):\n" + failures.join("\n");
  }
  alert(summary);
}());
