"""Run the local-only workbench API and, when built, its React interface."""

from workbench import create_app

if __name__ == "__main__":
    # No debugger/reloader: either would expose internals or reset in-memory runs.
    create_app().run(host="127.0.0.1", port=5055, debug=False, use_reloader=False, threaded=True)
