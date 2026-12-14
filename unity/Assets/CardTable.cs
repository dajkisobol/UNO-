using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;

public sealed class CardTable : MonoBehaviour
{
    [Serializable]
    private sealed class Card
    {
        public string id;
        public string color;
        public string value;
        public bool playable;
    }

    [Serializable]
    private sealed class Opponent
    {
        public int count;
        public bool active;
    }

    [Serializable]
    private sealed class Board
    {
        public Card[] hand;
        public Card topCard;
        public Opponent[] opponents;
        public int drawCount;
        public bool canDraw;
        public string activeColor;
        public bool reduceMotion;
    }

    private sealed class Piece
    {
        public GameObject Root;
        public Collider Surface;
        public Vector3 Target;
        public string Action;
    }

    private readonly Dictionary<string, Material> materials = new Dictionary<string, Material>();
    private readonly Dictionary<string, Piece> pieces = new Dictionary<string, Piece>();
    private readonly Dictionary<Collider, Piece> interactive = new Dictionary<Collider, Piece>();
    private Shader shader;
    private Font font;
    private Camera tableCamera;
    private string shownDiscard;
    private bool reduceMotion;
    private Material colorLamp;
    private Piece hovered;

#if UNITY_WEBGL && !UNITY_EDITOR
    [DllImport("__Internal")]
    private static extern void SendTableAction(string action);

    [DllImport("__Internal")]
    private static extern void NotifyTableReady();
#endif

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    private static void Bootstrap()
    {
        new GameObject("CardTable").AddComponent<CardTable>();
    }

    private void Awake()
    {
        shader = Resources.Load<Shader>("TableSurface");
        font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        BuildRoom();
#if UNITY_WEBGL && !UNITY_EDITOR
        WebGLInput.captureAllKeyboardInput = false;
#endif
#if UNITY_EDITOR
        ApplyBoard("{\"hand\":[{\"id\":\"1\",\"color\":\"red\",\"value\":\"5\",\"playable\":true},{\"id\":\"2\",\"color\":\"blue\",\"value\":\"reverse\",\"playable\":false},{\"id\":\"3\",\"color\":\"wild\",\"value\":\"wild4\",\"playable\":true}],\"topCard\":{\"id\":\"4\",\"color\":\"red\",\"value\":\"draw2\"},\"drawCount\":44,\"canDraw\":true,\"activeColor\":\"red\",\"opponents\":[{\"count\":6,\"active\":false},{\"count\":4,\"active\":true}]}");
#else
        ApplyBoard("{\"drawCount\":45}");
#endif
    }

#if UNITY_WEBGL && !UNITY_EDITOR
    private void Start()
    {
        NotifyTableReady();
    }
#endif

    private void BuildRoom()
    {
        tableCamera = new GameObject("Table camera").AddComponent<Camera>();
        tableCamera.transform.SetParent(transform);
        tableCamera.transform.position = new Vector3(0, 9.5f, -10.5f);
        tableCamera.transform.LookAt(new Vector3(0, 0, .35f));
        tableCamera.clearFlags = CameraClearFlags.SolidColor;
        tableCamera.backgroundColor = Hex("#10191A");
        tableCamera.fieldOfView = 42;

        RenderSettings.ambientMode = AmbientMode.Flat;
        RenderSettings.ambientLight = Hex("#B0B5A2");
        var key = new GameObject("Warm overhead light").AddComponent<Light>();
        key.transform.SetParent(transform);
        key.transform.rotation = Quaternion.Euler(53, -28, 0);
        key.type = LightType.Directional;
        key.color = Hex("#FFE3BA");
        key.intensity = 1.15f;
        key.shadows = LightShadows.Soft;

        var fill = new GameObject("Cool rim light").AddComponent<Light>();
        fill.transform.SetParent(transform);
        fill.transform.rotation = Quaternion.Euler(32, 155, 0);
        fill.type = LightType.Directional;
        fill.color = Hex("#98D5DE");
        fill.intensity = .55f;

        Cylinder("Floor", new Vector3(0, -1.32f, 0), new Vector3(40, .1f, 40), Material("floor", "#172425"));
        Cylinder("Walnut rim", new Vector3(0, -.62f, 0), new Vector3(11.9f, .52f, 8.3f), Material("wood", "#513628", .35f));
        Cylinder("Brass trim", new Vector3(0, -.158f, 0), new Vector3(11.42f, .045f, 7.92f), Material("brass", "#BB9260", .48f, .36f));
        Cylinder("Felt", new Vector3(0, -.11f, 0), new Vector3(11.23f, .105f, 7.73f), Material("felt", "#205344", .06f));
        Label(transform, "NOČNÍ STŮL", new Vector3(0, .012f, 1.2f), .04f, Hex("#CBA97F"));

        colorLamp = Material("lamp", "#525050", .46f, .21f);
        Cylinder("Active color", new Vector3(0, .022f, .67f), new Vector3(.26f, .022f, .26f), colorLamp);
    }

    public void ApplyBoard(string json)
    {
        Board board = JsonUtility.FromJson<Board>(json);
        reduceMotion = board.reduceMotion;
        var keep = new HashSet<string>();
        interactive.Clear();
        Color selected = Hex(Ink(board.activeColor));
        colorLamp.color = selected;
        colorLamp.SetColor("_Emission", selected * .4f);

        if (board.topCard != null)
        {
            bool changed = shownDiscard != board.topCard.id;
            shownDiscard = board.topCard.id;
            Place(keep, "discard:" + shownDiscard, board.topCard, new Vector3(-.72f, .042f, .18f),
                8, 1.08f, null, changed ? new Vector3(0, .7f, .7f) : Vector3.zero);
        }

        int depth = Mathf.Min(board.drawCount, 5);
        for (int i = 0; i < depth; i++)
        {
            string action = i == depth - 1 && board.canDraw ? "draw" : null;
            Place(keep, "deck:" + i, null, new Vector3(.79f + i * .013f, .035f + i * .052f, .18f),
                -8, 1.08f, action, Vector3.zero);
        }

        Card[] hand = board.hand ?? Array.Empty<Card>();
        float spacing = Mathf.Min(.92f, 7.1f / Mathf.Max(1, hand.Length - 1));
        for (int i = 0; i < hand.Length; i++)
        {
            Card card = hand[i];
            float offset = i - (hand.Length - 1) / 2f;
            float x = offset * spacing;
            Place(keep, "hand:" + card.id, card, new Vector3(x, .05f + i * .009f, -2.54f + .034f * x * x),
                Mathf.Clamp(offset * 2.4f, -18, 18), 1, card.playable ? "card:" + card.id : null,
                new Vector3(1, .6f, 1.8f));
        }

        Opponent[] opponents = board.opponents ?? Array.Empty<Opponent>();
        for (int i = 0; i < opponents.Length; i++)
        {
            Opponent opponent = opponents[i];
            float angle = opponents.Length == 1 ? 0 : Mathf.Lerp(-1.28f, 1.28f, (float)i / (opponents.Length - 1));
            Vector3 center = new Vector3(Mathf.Sin(angle) * 4.74f, .04f, Mathf.Cos(angle) * 2.99f);
            int visible = Mathf.Min(opponent.count, 5);
            for (int j = 0; j < visible; j++)
            {
                Vector3 position = center + new Vector3((j - (visible - 1) / 2f) * .095f, j * .026f, -j * .018f);
                Place(keep, "seat:" + i + ":" + j, null, position, angle * 20f, .52f, null, Vector3.zero);
            }
            if (opponent.active)
            {
                Vector3 position = center + new Vector3(0, -.01f, -.61f);
                Place(keep, "active:" + i, new Card { color = "yellow", value = "•" }, position,
                    0, .29f, null, Vector3.zero);
            }
        }

        foreach (string key in new List<string>(pieces.Keys))
        {
            if (keep.Contains(key)) continue;
            Destroy(pieces[key].Root);
            pieces.Remove(key);
        }
    }

    private void Place(HashSet<string> keep, string key, Card card, Vector3 target, float angle,
        float scale, string action, Vector3 arrival)
    {
        keep.Add(key);
        if (!pieces.TryGetValue(key, out Piece piece))
        {
            piece = CreatePiece(card);
            piece.Root.transform.position = reduceMotion ? target : target + arrival;
            pieces.Add(key, piece);
        }
        piece.Root.transform.localScale = Vector3.one * scale;
        piece.Root.transform.rotation = Quaternion.Euler(0, angle, 0);
        piece.Target = target;
        piece.Action = action;
        if (action != null) interactive[piece.Surface] = piece;
    }

    private Piece CreatePiece(Card card)
    {
        var root = new GameObject(card == null ? "Card back" : "Card face");
        root.transform.SetParent(transform);
        var body = Cube(root.transform, Vector3.zero, new Vector3(.82f, .055f, 1.2f), Material("edge", "#E1CDAB"));
        string ink = card?.color ?? "back";
        Cube(root.transform, new Vector3(0, .031f, 0), new Vector3(.755f, .008f, 1.128f), Material(ink, Ink(ink)));
        Cube(root.transform, new Vector3(0, .036f, .345f), new Vector3(.48f, .003f, .022f), Material("rule", "#DFC893"));
        Cube(root.transform, new Vector3(0, .036f, -.345f), new Vector3(.48f, .003f, .022f), Material("rule", "#DFC893"));
        string symbol = card == null ? "◇" : Symbol(card.value);
        Label(root.transform, symbol, new Vector3(0, .045f, 0), .103f, Color.white);
        return new Piece { Root = root, Surface = body.GetComponent<Collider>() };
    }

    private void Update()
    {
        tableCamera.fieldOfView = Mathf.Clamp(42 + (1.45f - tableCamera.aspect) * 22, 38, 65);
        hovered = null;
        if (Input.mousePresent || Input.touchCount > 0)
        {
            Vector3 pointer = Input.touchCount > 0 ? (Vector3)Input.GetTouch(0).position : Input.mousePosition;
            if (Physics.Raycast(tableCamera.ScreenPointToRay(pointer), out RaycastHit hit))
                interactive.TryGetValue(hit.collider, out hovered);
        }

        foreach (Piece piece in pieces.Values)
        {
            float lift = piece == hovered ? .25f : piece.Action != null && piece.Action.StartsWith("card:") ? .073f : 0;
            Vector3 target = piece.Target + new Vector3(0, lift, 0);
            piece.Root.transform.position = reduceMotion ? target :
                Vector3.Lerp(piece.Root.transform.position, target, 1 - Mathf.Exp(-Time.deltaTime * 15));
        }

        bool pressed = Input.touchCount > 0
            ? Input.GetTouch(0).phase == TouchPhase.Began : Input.GetMouseButtonDown(0);
        if (pressed && hovered?.Action != null)
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            SendTableAction(hovered.Action);
#else
            Debug.Log(hovered.Action);
#endif
        }
    }

    private Material Material(string key, string hex, float gloss = .25f, float metal = 0)
    {
        if (materials.TryGetValue(key, out Material cached)) return cached;
        var material = new Material(shader) { color = Hex(hex) };
        material.SetFloat("_Glossiness", gloss);
        material.SetFloat("_Metallic", metal);
        materials.Add(key, material);
        return material;
    }

    private void Cylinder(string name, Vector3 position, Vector3 size, Material material)
    {
        var item = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        item.name = name;
        item.transform.SetParent(transform);
        item.transform.position = position;
        item.transform.localScale = size;
        item.GetComponent<Renderer>().sharedMaterial = material;
        item.GetComponent<Collider>().enabled = false;
    }

    private static GameObject Cube(Transform parent, Vector3 position, Vector3 size, Material material)
    {
        var item = GameObject.CreatePrimitive(PrimitiveType.Cube);
        item.transform.SetParent(parent, false);
        item.transform.localPosition = position;
        item.transform.localScale = size;
        item.GetComponent<Renderer>().sharedMaterial = material;
        item.GetComponent<Collider>().enabled = position == Vector3.zero;
        return item;
    }

    private void Label(Transform parent, string value, Vector3 position, float size, Color ink)
    {
        var item = new GameObject("Label");
        item.transform.SetParent(parent, false);
        item.transform.localPosition = position;
        item.transform.localRotation = Quaternion.Euler(90, 0, 0);
        var text = item.AddComponent<TextMesh>();
        text.font = font;
        text.GetComponent<Renderer>().sharedMaterial = font.material;
        text.fontSize = 84;
        text.characterSize = size;
        text.anchor = TextAnchor.MiddleCenter;
        text.alignment = TextAlignment.Center;
        text.color = ink;
        text.text = value;
    }

    private static string Symbol(string value)
    {
        switch (value)
        {
            case "skip": return "⊘";
            case "reverse": return "⇄";
            case "draw2": return "+2";
            case "wild": return "✦";
            case "wild4": return "+4";
            default: return value;
        }
    }

    private static string Ink(string color)
    {
        switch (color)
        {
            case "red": return "#C63143";
            case "yellow": return "#BB7C20";
            case "green": return "#19765B";
            case "blue": return "#365CBD";
            case "back": return "#263C3B";
            default: return "#403E54";
        }
    }

    private static Color Hex(string hex)
    {
        ColorUtility.TryParseHtmlString(hex, out Color color);
        return color;
    }
}
