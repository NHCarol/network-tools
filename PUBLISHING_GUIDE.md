# Publishing Your DMVPN Tools to GitHub

Complete step-by-step guide for publishing your repository.

## What You Have

I've created a complete repository structure with:
- ✅ 5 complete working tools (dmvpn_probe.py, lte-probe.py, mtu-check.sh, lte-link-quality.jsx, multicast-verifier.jsx)
- ✅ Professional README.md
- ✅ MIT License
- ✅ .gitignore (protects sensitive data)
- ✅ Organized folder structure (cli/, web/, examples/)

## Step-by-Step Instructions

### STEP 1: Download and Extract

Download the `dmvpn-tools.tar.gz` file and extract it:

```bash
# Download from Claude (use the download button)
# Then extract:
tar -xzf dmvpn-tools.tar.gz
cd dmvpn-tools
```

### STEP 2: Verify the Files

Check that everything is there:

```bash
ls -la
# You should see: cli/, web/, examples/, README.md, LICENSE, .gitignore

ls cli/
# You should see: dmvpn_probe.py, lte-probe.py, mtu-check.sh, README.md

ls web/
# You should see: lte-link-quality.jsx, multicast-verifier.jsx, README.md
```

### STEP 3: Replace dmvpn_probe.py (if you have a different version)

If your downloaded dmvpn_probe.py is different from the one I created:

```bash
cp /path/to/your/dmvpn_probe.py cli/dmvpn_probe.py
```

### STEP 4: Create Repository on GitHub

1. Go to github.com and log in
2. Click the **+** icon (top right) → **New repository**
3. Fill out the form:
   - **Repository name**: `dmvpn-tools` (or your preferred name)
   - **Description**: "DMVPN diagnostic and troubleshooting tools for field deployments"
   - **Public** (recommended for portfolio visibility)
   - **IMPORTANT**: Do NOT check any boxes (no README, no .gitignore, no license)
4. Click **Create repository**

GitHub will show you a page with setup commands - **keep this page open**.

### STEP 5: Initialize Git Locally

In your dmvpn-tools directory:

```bash
# Initialize Git
git init

# Add all files
git add .

# Check what will be committed (optional but recommended)
git status

# Make your first commit
git commit -m "Initial commit: DMVPN diagnostic tools"
```

**What this does:**
- `git init` - Creates a Git repository in this folder
- `git add .` - Stages all files for commit
- `git commit` - Saves the current state with a message

### STEP 6: Connect to GitHub

Look at the GitHub page from Step 4. Find the section that says "…or push an existing repository from the command line" and copy the URL that looks like:

```
https://github.com/carolgardner-git/dmvpn-tools.git
```

Then run these commands (using YOUR repository URL):

```bash
# Connect to your GitHub repository
git remote add origin https://github.com/carolgardner-git/dmvpn-tools.git

# Rename the branch to 'main' (GitHub's default)
git branch -M main

# Push your code to GitHub
git push -u origin main
```

**What this does:**
- `git remote add origin` - Tells Git where your GitHub repository is
- `git branch -M main` - Renames your branch to 'main' (GitHub standard)
- `git push -u origin main` - Uploads your code to GitHub

### STEP 7: Verify on GitHub

Go to your repository URL:
```
https://github.com/carolgardner-git/dmvpn-tools
```

You should see:
- Your README displayed on the main page
- All your folders (cli/, web/, examples/)
- All your files

---

## Making Updates Later

When you want to update your repository with changes:

```bash
# Check what changed
git status

# Add the changed files
git add .

# Commit with a descriptive message
git commit -m "Added X feature" 

# Push to GitHub
git push
```

---

## Common Git Commands Reference

```bash
git status          # See what files changed
git add .           # Stage all changes
git add file.py     # Stage specific file
git commit -m "msg" # Save changes with message
git push            # Upload to GitHub
git log             # See commit history
git diff            # See what changed in files
```

---

## Troubleshooting

**"Permission denied" when pushing:**
- GitHub may ask for authentication
- Use a Personal Access Token instead of password
- Go to GitHub Settings → Developer settings → Personal access tokens

**"Repository not found":**
- Double-check the repository URL
- Make sure the repository exists on GitHub
- Verify you're logged into the correct GitHub account

**"Nothing to commit":**
- All files are already committed
- Use `git status` to see the current state

---

## Next Steps

Once published:
1. Add the repository URL to your resume/portfolio
2. Update your nhcarol.com website to link to the repo
3. Consider adding screenshots or demo videos to the README
4. Share the link when you mention these tools in job applications

Your repository will be at:
```
https://github.com/carolgardner-git/dmvpn-tools
```

---

## Need Help?

If you get stuck at any step:
1. Take a screenshot of the error message
2. Show me what step you're on
3. I'll help you troubleshoot
