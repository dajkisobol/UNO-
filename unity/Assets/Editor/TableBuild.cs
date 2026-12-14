using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class TableBuild
{
    private const string ScenePath = "Assets/Table.unity";

    [MenuItem("Noční stůl/Otevřít scénu")]
    public static void OpenScene()
    {
        if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
        if (File.Exists(ScenePath)) EditorSceneManager.OpenScene(ScenePath);
        else CreateScene();
    }

    [MenuItem("Noční stůl/Sestavit webový klient")]
    public static void BuildWeb()
    {
        string output = Path.GetFullPath(Path.Combine(Application.dataPath, "../../public/unity"));
        string ready = Path.Combine(output, "ready.json");
        if (File.Exists(ready)) File.Delete(ready);
        if (!File.Exists(ScenePath)) CreateScene();
        PlayerSettings.productName = "Noční stůl";
        PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
        PlayerSettings.WebGL.dataCaching = false;
        string build = Path.GetFullPath(Path.Combine(Application.dataPath, "../Temp/UnoWebGL/Table"));
        Directory.CreateDirectory(Path.GetDirectoryName(build));
        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
        {
            scenes = new[] { ScenePath },
            locationPathName = build,
            target = BuildTarget.WebGL,
            options = BuildOptions.None
        });
        if (report.summary.result != BuildResult.Succeeded)
            throw new BuildFailedException("Unity Web build failed: " + report.summary.result);

        string published = Path.Combine(output, "Build");
        Directory.CreateDirectory(published);
        foreach (string extension in new[] { ".loader.js", ".framework.js", ".data", ".wasm" })
        {
            string destination = Path.Combine(published, "Table" + extension);
            File.Copy(Path.Combine(build, "Build", "Table" + extension), destination, true);
            if (new FileInfo(destination).Length == 0) throw new BuildFailedException("Empty build artifact: " + destination);
        }
        File.WriteAllText(ready, "{\"ready\":true}");
    }

    private static void CreateScene()
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        if (!EditorSceneManager.SaveScene(scene, ScenePath))
            throw new InvalidOperationException("Could not save " + ScenePath);
    }
}
